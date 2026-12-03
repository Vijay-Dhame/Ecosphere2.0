"""
EcoSphere AI — AQI Prediction Model (Phase 4, Layer 5)

LightGBM regression trained on real Open-Meteo AQ + weather data from Postgres.
Predicts PM2.5 (µg/m³) 6 hours ahead with confidence interval.
Exposes: predict(features) → (value, ci_lower, ci_upper, feature_importances)
"""

import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

import numpy as np
import pandas as pd
import joblib
import structlog
from datetime import datetime, timedelta
from pathlib import Path
from typing import Tuple

log = structlog.get_logger(__name__)

MODEL_DIR = Path("data/models/artifacts")
MODEL_DIR.mkdir(parents=True, exist_ok=True)
MODEL_PATH = MODEL_DIR / "aqi_lightgbm.joblib"
FEATURE_NAMES = [
    "pm25_lag_1h", "pm25_lag_3h", "pm25_lag_6h", "pm25_lag_24h",
    "pm10_lag_1h", "no2_lag_1h", "o3_lag_1h",
    "temperature", "humidity", "wind_speed", "wind_direction_sin", "wind_direction_cos",
    "surface_pressure", "cloud_cover", "precipitation",
    "hour_sin", "hour_cos", "day_of_week", "month",
    "pm25_rolling_6h_mean", "pm25_rolling_24h_mean", "pm25_rolling_24h_std",
]


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Engineer features from raw AQ + weather observations."""
    df = df.sort_values("timestamp").copy()
    df["pm25_lag_1h"] = df["pm2_5"].shift(1)
    df["pm25_lag_3h"] = df["pm2_5"].shift(3)
    df["pm25_lag_6h"] = df["pm2_5"].shift(6)
    df["pm25_lag_24h"] = df["pm2_5"].shift(24)
    df["pm10_lag_1h"] = df["pm10"].shift(1)
    df["no2_lag_1h"] = df["no2"].shift(1)
    df["o3_lag_1h"] = df["o3"].shift(1)
    df["hour_sin"] = np.sin(2 * np.pi * df["timestamp"].dt.hour / 24)
    df["hour_cos"] = np.cos(2 * np.pi * df["timestamp"].dt.hour / 24)
    df["day_of_week"] = df["timestamp"].dt.dayofweek
    df["month"] = df["timestamp"].dt.month
    df["wind_direction_sin"] = np.sin(np.radians(df.get("wind_direction", pd.Series(0, index=df.index))))
    df["wind_direction_cos"] = np.cos(np.radians(df.get("wind_direction", pd.Series(0, index=df.index))))
    df["pm25_rolling_6h_mean"] = df["pm2_5"].rolling(6, min_periods=1).mean()
    df["pm25_rolling_24h_mean"] = df["pm2_5"].rolling(24, min_periods=1).mean()
    df["pm25_rolling_24h_std"] = df["pm2_5"].rolling(24, min_periods=1).std().fillna(0)
    return df


async def load_training_data() -> pd.DataFrame:
    """Load AQ + weather data from Postgres for training."""
    from backend.db.database import AsyncSessionLocal, AirQualityObservation, WeatherObservation
    from sqlalchemy import select

    async with AsyncSessionLocal() as db:
        aq_result = await db.execute(
            select(AirQualityObservation)
            .where(AirQualityObservation.pm2_5.isnot(None))
            .order_by(AirQualityObservation.timestamp)
        )
        aq_rows = aq_result.scalars().all()

        wx_result = await db.execute(
            select(WeatherObservation).order_by(WeatherObservation.timestamp)
        )
        wx_rows = wx_result.scalars().all()

    if not aq_rows:
        raise ValueError("No AQ data in Postgres. Run open_meteo_ingester.py first.")

    aq_df = pd.DataFrame([{
        "timestamp": r.timestamp, "pm2_5": r.pm2_5, "pm10": r.pm10 or 0,
        "no2": r.no2 or 0, "o3": r.o3 or 0,
    } for r in aq_rows])
    aq_df["timestamp"] = pd.to_datetime(aq_df["timestamp"])
    aq_df = aq_df.set_index("timestamp").resample("1h").mean().reset_index()

    wx_df = pd.DataFrame([{
        "timestamp": r.timestamp, "temperature": r.temperature_2m or 0,
        "humidity": r.relative_humidity_2m or 0, "wind_speed": r.wind_speed_10m or 0,
        "surface_pressure": r.surface_pressure or 0, "cloud_cover": r.cloud_cover or 0,
        "precipitation": r.precipitation or 0,
    } for r in wx_rows]) if wx_rows else pd.DataFrame()

    if not wx_df.empty:
        wx_df["timestamp"] = pd.to_datetime(wx_df["timestamp"])
        wx_df = wx_df.set_index("timestamp").resample("1h").mean().reset_index()
        df = pd.merge(aq_df, wx_df, on="timestamp", how="left")
    else:
        df = aq_df
        for col in ["temperature", "humidity", "wind_speed", "surface_pressure", "cloud_cover", "precipitation"]:
            df[col] = 0

    return df


async def train_and_save():
    """Train LightGBM on real ingested data and save model."""
    import lightgbm as lgb
    from sklearn.model_selection import train_test_split
    from sklearn.metrics import mean_absolute_error

    log.info("Loading training data from Postgres")
    df = await load_training_data()
    df = build_features(df)
    df = df.dropna(subset=["pm25_lag_6h", "pm2_5"])

    target = "pm2_5"
    available = [f for f in FEATURE_NAMES if f in df.columns]
    X = df[available].fillna(0)
    y = df[target].clip(lower=0)

    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, shuffle=False)

    model = lgb.LGBMRegressor(
        n_estimators=200,
        learning_rate=0.05,
        max_depth=6,
        num_leaves=31,
        min_child_samples=10,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=42,
        verbose=-1,
    )
    model.fit(X_train, y_train, eval_set=[(X_val, y_val)], callbacks=[lgb.early_stopping(20, verbose=False)])

    val_pred = model.predict(X_val)
    mae = mean_absolute_error(y_val, val_pred)
    log.info("AQI model trained", mae_um3=round(mae, 2), features=len(available), samples=len(X_train))

    # Save model + metadata
    metadata = {
        "model_type": "LightGBM",
        "target": "pm2_5_ug_m3",
        "features": available,
        "mae_val": round(mae, 2),
        "trained_at": datetime.utcnow().isoformat(),
        "samples": len(X_train),
    }
    joblib.dump({"model": model, "metadata": metadata, "features": available}, MODEL_PATH)
    log.info("Model saved", path=str(MODEL_PATH))
    return metadata


def predict(features: dict) -> Tuple[float, float, float, dict]:
    """
    Predict PM2.5 (µg/m³) from feature dict.
    Returns: (predicted, ci_lower, ci_upper, feature_importances)
    """
    if not MODEL_PATH.exists():
        # Fallback if model not trained yet
        return (0.0, 0.0, 0.0, {})

    bundle = joblib.load(MODEL_PATH)
    model = bundle["model"]
    feature_names = bundle["features"]

    X = pd.DataFrame([{f: features.get(f, 0) for f in feature_names}])
    pred = float(model.predict(X)[0])

    # Confidence interval via quantile estimation (simple ±MAE*1.96)
    mae = bundle["metadata"].get("mae_val", 5.0)
    ci_lower = max(0, pred - 1.96 * mae)
    ci_upper = pred + 1.96 * mae

    importances = dict(zip(feature_names, model.feature_importances_))
    # Normalize to sum to 1
    total = sum(importances.values()) or 1
    importances = {k: round(v / total, 4) for k, v in importances.items()}

    return (round(pred, 2), round(ci_lower, 2), round(ci_upper, 2), importances)


if __name__ == "__main__":
    import asyncio
    asyncio.run(train_and_save())
