import math

import pytest

from app.services.georef import (
    METERS_PER_DEG_LAT,
    METERS_PER_DEG_LNG,
    apply_calibration,
    fit_calibration,
)

ORIGIN_LAT = -1.09
ORIGIN_LNG = 37.02


def geo(east: float, north: float) -> tuple[float, float]:
    lat = ORIGIN_LAT + north / METERS_PER_DEG_LAT
    lng = ORIGIN_LNG + east / (METERS_PER_DEG_LNG * math.cos(math.radians(ORIGIN_LAT)))
    return lat, lng


def point(east: float, north: float) -> tuple[float, float, float, float]:
    lat, lng = geo(east, north)
    return lat, lng, 0.8 * east + 500, -0.8 * north + 500


def test_recovers_scale_and_position():
    georef = fit_calibration(
        [point(-300, -200), point(300, -200), point(0, 300), point(100, 100)]
    )
    assert georef["meters_per_unit"] == pytest.approx(1.25, abs=1e-3)
    assert georef["rmse_m"] < 0.05
    lat, lng = geo(50, -100)
    x, y = apply_calibration(georef, lat, lng)
    assert x == pytest.approx(540, abs=0.05)
    assert y == pytest.approx(580, abs=0.05)


def test_rejects_points_on_one_line():
    with pytest.raises(ValueError):
        fit_calibration([point(0, 0), point(100, 0), point(200, 0)])


def test_rejects_identical_points():
    with pytest.raises(ValueError):
        fit_calibration([point(10, 10), point(10, 10), point(10, 10)])