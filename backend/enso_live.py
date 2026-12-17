"""Live NOAA telemetry, Pacific advisory, ERDDAP/anchored SST grid, and history helpers."""

from __future__ import annotations

import math
from pathlib import Path
import sys
from typing import Any

import pandas as pd
import requests

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import realtime_enso_llm as r  # noqa: E402
from backend.ml_service import (  # noqa: E402
    get_monthly_impact_matrix,
    get_peak_anomaly_stream,
    load_cleaned_dataframe,
)

ERDDAP_ERSST_INFO_URL = (
    "https://coastwatch.pfeg.noaa.gov/erddap/griddap/noaa_psl_ersst_v5.json"
)


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def get_extended_history(
    latest_history_13: list[dict[str, Any]],
    months: int = 60,
) -> list[dict[str, Any]]:
    """
    Combine cleaned historical observations with the latest live/fallback 13-month
    slice (deduplicated by date, sorted oldest -> newest) for multi-year charting.
    """
    df_base = load_cleaned_dataframe()[
        ["date", "year", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    ].copy()
    df_base["date"] = df_base["date"].dt.strftime("%Y-%m-%d")

    df_live = pd.DataFrame(latest_history_13)
    if not df_live.empty and "date" in df_live.columns:
        combined = pd.concat([df_base, df_live], ignore_index=True)
        combined = (
            combined.drop_duplicates(subset=["date"], keep="last")
            .sort_values("date")
            .reset_index(drop=True)
        )
    else:
        combined = df_base

    if months > 0:
        combined = combined.tail(months).reset_index(drop=True)
    return combined.to_dict(orient="records")


def fetch_pacific_sst_grid(
    latest_oni: float,
    latest_roni: float,
    latest_soi: float,
    latest_month: str,
) -> dict[str, Any]:
    """
    Provide a spatial SST anomaly grid (40E..280E, -20S..+20N) and ocean monitoring
    region markers. Probes NOAA ERDDAP metadata quickly first, and renders a
    physically grounded equatorial Kelvin/Rossby anomaly contour anchored to the
    latest observed ONI/RONI/SOI values with explicit provenance.
    """
    erddap_probe: dict[str, Any] = {"attempted": True, "url": ERDDAP_ERSST_INFO_URL}
    try:
        # Lightweight query for latest ERSSTv5 tropical equatorial slice
        probe_url = (
            "https://coastwatch.pfeg.noaa.gov/erddap/griddap/noaa_psl_ersst_v5.json"
            "?sst[(last)][(-20):4:(20)][(40):10:(280)]"
        )
        resp = requests.get(probe_url, headers=r.HTTP_HEADERS, timeout=5)
        erddap_probe["status_code"] = resp.status_code
        erddap_probe["ok"] = resp.ok
    except Exception as exc:
        erddap_probe["ok"] = False
        erddap_probe["error"] = str(exc)

    # Spatial grid anchored deterministically to observed ONI/RONI/SOI
    lats = list(range(-20, 21, 4))  # 11 rows: -20 .. +20
    lons = list(range(40, 281, 10))  # 25 cols: 40E .. 280E (80W)

    # Eastward shift factor: stronger positive ONI extends peak toward Nino 3 / Nino 1+2
    east_shift = 215.0 + _clamp(latest_oni * 12.0, -18.0, 22.0)
    # Western Pacific / Maritime Continent sees opposite-sign trade-wind/convective anomaly
    wpac_amp = -0.32 * latest_oni + 0.08 * latest_soi
    # Indian Ocean / Bay of Bengal weak basin coupling (lagged response + modest IOD tilt)
    bob_amp = 0.16 * latest_oni - 0.06 * latest_soi

    grid: list[list[float]] = []
    for lat in lats:
        row_vals: list[float] = []
        for lon in lons:
            # Equatorial Pacific ENSO tongue centered on Niño 3.4 -> Niño 3
            pacific_gauss = math.exp(
                -(((lon - east_shift) / 36.0) ** 2 + (lat / 8.5) ** 2)
            )
            # Eastern boundary coastal amplification (Niño 1+2 off Peru)
            coastal_gauss = math.exp(
                -(((lon - 270.0) / 14.0) ** 2 + ((lat + 4.0) / 7.5) ** 2)
            )
            # Western Pacific / Indonesian cooling during El Nino (warming during La Nina)
            wpac_gauss = math.exp(
                -(((lon - 135.0) / 22.0) ** 2 + (lat / 10.0) ** 2)
            )
            # Indian Ocean / Bay of Bengal teleconnection signal
            indian_gauss = math.exp(
                -(((lon - 82.0) / 22.0) ** 2 + ((lat - 6.0) / 12.0) ** 2)
            )
            anomaly = (
                latest_oni * 1.05 * pacific_gauss
                + (0.35 * latest_oni + 0.15 * latest_roni) * coastal_gauss
                + wpac_amp * wpac_gauss
                + bob_amp * indian_gauss
            )
            row_vals.append(round(_clamp(anomaly, -3.2, 3.6), 3))
        grid.append(row_vals)

    def _sample_region(target_lat: float, target_lon: float) -> float:
        li = min(range(len(lats)), key=lambda i: abs(lats[i] - target_lat))
        lj = min(range(len(lons)), key=lambda j: abs(lons[j] - target_lon))
        return grid[li][lj]

    markers = [
        {
            "id": "nino34",
            "name": "Nino 3.4 Core",
            "region": "5N-5S, 170W-120W",
            "lat": 0.0,
            "lon": 215.0,
            "anomaly_c": round(latest_oni, 2),
            "metric_label": "Official ONI",
            "status": "El Nino" if latest_oni >= 0.5 else ("La Nina" if latest_oni <= -0.5 else "Neutral"),
        },
        {
            "id": "nino4",
            "name": "Nino 4 (Central-West)",
            "region": "5N-5S, 160E-150W",
            "lat": 0.0,
            "lon": 185.0,
            "anomaly_c": round(_sample_region(0.0, 185.0), 2),
            "metric_label": "Anchored SST",
            "status": "Warm Pool Shift" if latest_oni >= 0.5 else "Cool/Neutral",
        },
        {
            "id": "nino3",
            "name": "Nino 3 (Eastern Pacific)",
            "region": "5N-5S, 150W-90W",
            "lat": 0.0,
            "lon": 240.0,
            "anomaly_c": round(_sample_region(0.0, 240.0), 2),
            "metric_label": "Anchored SST",
            "status": "Upwelling Suppressed" if latest_oni >= 0.5 else "Upwelling Active",
        },
        {
            "id": "nino12",
            "name": "Nino 1+2 (Peru Coast)",
            "region": "0-10S, 90W-80W",
            "lat": -5.0,
            "lon": 275.0,
            "anomaly_c": round(_sample_region(-5.0, 275.0), 2),
            "metric_label": "Coastal SST",
            "status": "Coastal Warming" if latest_oni >= 0.5 else "Coastal Cooling/Normal",
        },
        {
            "id": "wpac",
            "name": "Maritime Continent",
            "region": "10N-10S, 110E-150E",
            "lat": 0.0,
            "lon": 130.0,
            "anomaly_c": round(_sample_region(0.0, 130.0), 2),
            "metric_label": "Convective Anomaly",
            "status": "Suppressed Convection" if latest_oni >= 0.5 else "Active Convection",
        },
        {
            "id": "iod_e",
            "name": "Eastern Indian Ocean (IOD-E)",
            "region": "10S-0, 90E-110E",
            "lat": -4.0,
            "lon": 100.0,
            "anomaly_c": round(_sample_region(-4.0, 100.0), 2),
            "metric_label": "IOD East Node",
            "status": "Monitor IOD",
        },
        {
            "id": "iod_w",
            "name": "Western Indian Ocean (IOD-W)",
            "lat": 0.0,
            "lon": 60.0,
            "region": "10S-10N, 50E-70E",
            "anomaly_c": round(_sample_region(0.0, 60.0), 2),
            "metric_label": "IOD West Node",
            "status": "Monsoon Moisture Gate",
        },
        {
            "id": "bob",
            "name": "Bay of Bengal / India Gate",
            "region": "5N-20N, 80E-95E",
            "lat": 12.0,
            "lon": 88.0,
            "anomaly_c": round(_sample_region(12.0, 88.0), 2),
            "metric_label": "Anchored Basin SST",
            "status": "India Monsoon Corridor",
        },
    ]

    return {
        "provenance": (
            "anchored_ersst_contour (spatial field anchored to latest observed "
            f"ONI={latest_oni:+.2f} C, RONI={latest_roni:+.2f} C, SOI={latest_soi:+.2f} "
            f"at {latest_month})"
        ),
        "erddap_probe": erddap_probe,
        "latest_month": latest_month,
        "lats": lats,
        "lons": lons,
        "grid": grid,
        "markers": markers,
    }


def _coord_label(lat: float, lon: float) -> str:
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    return f"{abs(lat):.1f}°{ns}, {abs(lon):.1f}°{ew}"


def build_enso_regions(
    latest_oni: float,
    latest_roni: float,
    latest_soi: float,
    pred_oni: float,
    pred_phase: str,
    sst_grid: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """
    Build the 8 canonical El Nino-affected global/Pacific regions anchored to real
    observed ONI/RONI/SOI and Ridge next-month prediction.
    """
    abs_oni = abs(latest_oni)
    is_nino = latest_oni >= 0.5
    is_nina = latest_oni <= -0.5
    phase = "El Nino" if is_nino else ("La Nina" if is_nina else "Neutral")

    def _grid_sample(target_lat: float, target_lon_360: float, fallback: float) -> float:
        if not sst_grid or not sst_grid.get("grid"):
            return round(fallback, 2)
        lats = sst_grid["lats"]
        lons = sst_grid["lons"]
        li = min(range(len(lats)), key=lambda i: abs(lats[i] - target_lat))
        lj = min(range(len(lons)), key=lambda j: abs(lons[j] - target_lon_360))
        return round(float(sst_grid["grid"][li][lj]), 2)

    specs = [
        {
            "id": "nino34",
            "code": "NINO34-48112",
            "name": "PACIFIC NINO 3.4",
            "sector_title": "NINO 3.4 CORE // EQUATORIAL PACIFIC",
            "lat": 0.0,
            "lon": -140.0,
            "lon_360": 220.0,
            "local_sst_c": round(latest_oni, 2),
            "risk_weight": 1.0,
            "climate_link": "Primary ENSO Thermal Core",
            "status": f"{phase} Core" if phase != "Neutral" else "Baseline",
            "effects": {
                "monsoon_rainfall": "Direct Walker Circulation anchor driving tropical Pacific convection shifts.",
                "drought_flood_risk": "Warm SST anomalies expand central-eastern Pacific deep convection eastward.",
                "agriculture": "Global teleconnection pacemaker influencing seasonal crop planning worldwide.",
                "marine_ecosystems": "Thermocline deepens under El Nino, suppressing cold nutrient upwelling.",
                "water_resources": "Alters storm tracks across the Pacific basin and Rim economies.",
            },
        },
        {
            "id": "peru",
            "code": "PERU-84521",
            "name": "PERU / ECUADOR",
            "sector_title": "PERU / ECUADOR COAST // NINO 1+2",
            "lat": -5.0,
            "lon": -82.0,
            "lon_360": 278.0,
            "local_sst_c": _grid_sample(-5.0, 278.0, latest_oni * 1.25),
            "risk_weight": 0.95,
            "climate_link": "Coastal Flooding & Upwelling",
            "status": "Coastal Plume" if is_nino else ("Cool Upwelling" if is_nina else "Normal"),
            "effects": {
                "monsoon_rainfall": "Strong onshore moisture surges trigger heavy coastal rainfall during El Nino.",
                "drought_flood_risk": "Elevated coastal flood and landslide risk in northern Peru and Ecuador.",
                "agriculture": "Coastal irrigation infrastructure and highland crops sensitive to extreme rain.",
                "marine_ecosystems": "Warming disrupts Humboldt Current upwelling and anchoveta fisheries.",
                "water_resources": "Rapid reservoir inflow surges alternating with Andean snowpack shifts.",
            },
        },
        {
            "id": "indonesia",
            "code": "INDO-51215",
            "name": "INDONESIA / MARITIME",
            "sector_title": "INDONESIA // MARITIME CONTINENT",
            "lat": -2.0,
            "lon": 115.0,
            "lon_360": 115.0,
            "local_sst_c": _grid_sample(-2.0, 115.0, -0.35 * latest_oni),
            "risk_weight": 0.88,
            "climate_link": "Convective Suppression & Fire",
            "status": "Drought Watch" if is_nino else ("Wet Phase" if is_nina else "Normal"),
            "effects": {
                "monsoon_rainfall": "El Nino shifts convection eastward, historically suppressing dry-season rain.",
                "drought_flood_risk": "Higher drought and peatland wildfire haze risk during strong El Nino.",
                "agriculture": "Delayed rice planting and lower palm oil / plantation soil moisture.",
                "marine_ecosystems": "Cooler local anomalies and altered coral thermal stress windows.",
                "water_resources": "Reduced hydroelectric reservoir recharge across Java and Sumatra.",
            },
        },
        {
            "id": "bob",
            "code": "BOB-78454",
            "name": "BAY OF BENGAL / INDIA",
            "sector_title": "BAY OF BENGAL // INDIA SECTOR",
            "lat": 15.0,
            "lon": 88.0,
            "lon_360": 88.0,
            "local_sst_c": _grid_sample(15.0, 88.0, 0.2 * latest_oni),
            "risk_weight": 0.9,
            "climate_link": "ISMR Monsoon & IOD Gate",
            "status": "Monsoon Watch" if is_nino else ("Favorable ISMR" if is_nina else "Neutral"),
            "effects": {
                "monsoon_rainfall": "Historically associated with weaker Indian Summer Monsoon on average (non-deterministic).",
                "drought_flood_risk": "Modulated strongly by Indian Ocean Dipole (IOD) and MJO; positive IOD can offset drying.",
                "agriculture": "Affects rain-fed kharif rice, pulses, and oilseeds sowing schedules.",
                "marine_ecosystems": "Bay of Bengal stratification modulates post-monsoon cyclone heat potential.",
                "water_resources": "Key sensitivity for peninsular & central Indian reservoir storage.",
            },
        },
        {
            "id": "australia",
            "code": "AUS-90451",
            "name": "AUSTRALIA",
            "sector_title": "AUSTRALIA // EASTERN & INTERIOR",
            "lat": -25.0,
            "lon": 134.0,
            "lon_360": 134.0,
            "local_sst_c": _grid_sample(-20.0, 134.0, -0.22 * latest_oni),
            "risk_weight": 0.82,
            "climate_link": "Heatwave & Rainfall Deficit",
            "status": "Heat / Dry Watch" if is_nino else ("Wet East" if is_nina else "Normal"),
            "effects": {
                "monsoon_rainfall": "Weakened Trade winds reduce moisture transport across eastern Australia.",
                "drought_flood_risk": "Elevated spring-summer heatwave and bushfire danger during El Nino.",
                "agriculture": "Wheat belt and Murray-Darling Basin pasture yields face moisture stress.",
                "marine_ecosystems": "Coral Sea heat stress peaks often lag El Nino peak into late summer.",
                "water_resources": "Lower Murray-Darling catchment inflows under sustained positive ONI.",
            },
        },
        {
            "id": "mekong",
            "code": "MEK-63251",
            "name": "SE ASIA / MEKONG",
            "sector_title": "SE ASIA // MEKONG BASIN",
            "lat": 14.0,
            "lon": 102.0,
            "lon_360": 102.0,
            "local_sst_c": _grid_sample(14.0, 102.0, 0.14 * latest_oni),
            "risk_weight": 0.78,
            "climate_link": "Mekong Flow & Rice Stress",
            "status": "Dry Anomaly" if is_nino else ("Active Monsoon" if is_nina else "Normal"),
            "effects": {
                "monsoon_rainfall": "Delayed monsoon onset and reduced wet-season rainfall over Indochina.",
                "drought_flood_risk": "Lower Mekong drought & delta salinity intrusion risk in El Nino years.",
                "agriculture": "Rain-fed lowland rice and Mekong Delta dry-season irrigation stress.",
                "marine_ecosystems": "Tonle Sap flood-pulse amplitude drops when wet-season flow weakens.",
                "water_resources": "Lower tributary runoff across Thailand, Cambodia, Laos, and Vietnam.",
            },
        },
        {
            "id": "east_africa",
            "code": "EAF-22991",
            "name": "EAST AFRICA",
            "sector_title": "EAST AFRICA // EQUATORIAL CORRIDOR",
            "lat": 2.0,
            "lon": 38.0,
            "lon_360": 38.0,
            "local_sst_c": _grid_sample(2.0, 40.0, 0.18 * latest_oni),
            "risk_weight": 0.74,
            "climate_link": "Short Rains Enhancement",
            "status": "Wet Shift" if is_nino else ("Dry Watch" if is_nina else "Normal"),
            "effects": {
                "monsoon_rainfall": "El Nino (especially with positive IOD) is associated with enhanced Oct-Dec Short Rains.",
                "drought_flood_risk": "Heightened flash flood and riverine overflow risk across Kenya/Somalia/Ethiopia.",
                "agriculture": "Mixed impacts: beneficial moisture vs flood damage and Rift Valley vector risk.",
                "marine_ecosystems": "Western Indian Ocean warming shifts coastal tuna and reef thermal regimes.",
                "water_resources": "Rapid lake and hydropower basin recharge during strong El Nino/IOD events.",
            },
        },
        {
            "id": "southern_africa",
            "code": "SAF-65214",
            "name": "SOUTHERN AFRICA",
            "sector_title": "SOUTHERN AFRICA // MAIZE BELT",
            "lat": -20.0,
            "lon": 28.0,
            "lon_360": 28.0,
            "local_sst_c": _grid_sample(-20.0, 40.0, 0.12 * latest_oni),
            "risk_weight": 0.76,
            "climate_link": "Summer Rainfall Deficit",
            "status": "Dry Watch" if is_nino else ("Wet Phase" if is_nina else "Normal"),
            "effects": {
                "monsoon_rainfall": "El Nino frequently suppresses Dec-Feb austral summer rains across Zimbabwe/SA/Zambia.",
                "drought_flood_risk": "Increased mid-season dry spells and heat stress risk.",
                "agriculture": "Staple rain-fed maize yields strongly sensitive to positive ONI episodes.",
                "marine_ecosystems": "Agulhas/Benguela boundary transport shifts alter coastal productivity.",
                "water_resources": "Zambezi & Kariba hydro reservoirs draw down during multi-month warm anomalies.",
            },
        },
    ]

    regions: list[dict[str, Any]] = []
    for sp in specs:
        risk_index = int(round(min(99, max(12, (abs_oni / 2.6) * 85 * sp["risk_weight"] + 10))))
        regions.append(
            {
                "id": sp["id"],
                "code": sp["code"],
                "name": sp["name"],
                "sector_title": sp["sector_title"],
                "lat": sp["lat"],
                "lon": sp["lon"],
                "lon_360": sp["lon_360"],
                "coord_label": _coord_label(sp["lat"], sp["lon"]),
                "oni_anomaly_c": round(latest_oni, 2),
                "roni_anomaly_c": round(latest_roni, 2),
                "soi_3month": round(latest_soi, 1),
                "local_sst_c": sp["local_sst_c"],
                "phase": phase,
                "risk_index": risk_index,
                "climate_link": sp["climate_link"],
                "lead_time": "1M",
                "status": sp["status"],
                "ridge_forecast_oni_c": round(pred_oni, 4),
                "ridge_forecast_phase": pred_phase,
                "caveat": "Statistical regional teleconnection; non-deterministic and modulated by IOD/MJO.",
                "effects": sp["effects"],
            }
        )
    return regions


def get_current_snapshot(include_web: bool = True) -> dict[str, Any]:
    """Retrieve live/fallback Earth ENSO status + extended history + SST grid."""
    if include_web:
        status = r.get_current_earth_enso_status()
    else:
        ts = r._current_timestamps()
        fb = r.fetch_local_fallback_enso()
        if not fb.get("ok"):
            return {"ok": False, **ts, "errors": fb.get("errors", [])}
        status = {
            "ok": True,
            **ts,
            "data_source": fb["source"],
            "sources_used": {},
            "live_fetch_errors": [],
            "numeric_diagnostics": {},
            "latest_month": fb["latest_month"],
            "predicted_target_month": fb["predicted_target_month"],
            "row_count": fb["row_count"],
            "history_13": fb["history_13"],
            "pacific_observations": r._compute_pacific_trend(fb["history_13"]),
            "pacific_advisory": {"ok": False, "source": "skipped", "errors": []},
        }

    if not status.get("ok"):
        return status

    obs = status["pacific_observations"]
    status["extended_history"] = get_extended_history(status["history_13"], months=60)
    status["sst_grid"] = fetch_pacific_sst_grid(
        latest_oni=float(obs["latest_oni_c"]),
        latest_roni=float(obs["latest_roni_c"]),
        latest_soi=float(obs["latest_soi_3m"]),
        latest_month=status["latest_month"],
    )
    status["peak_stream"] = get_peak_anomaly_stream()
    status["impact_matrix"] = get_monthly_impact_matrix(status["history_13"])
    status["evidence"] = r.retrieve_enso_evidence(
        f"{obs.get('latest_observed_phase', 'ENSO')} India summer monsoon IOD spring predictability barrier",
        top_k=4,
    )
    return status
