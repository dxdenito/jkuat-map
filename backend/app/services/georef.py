import math
from typing import Any

METERS_PER_DEG_LAT = 110540.0
METERS_PER_DEG_LNG = 111320.0


def to_local(lat: float, lng: float, origin_lat: float, origin_lng: float) -> tuple[float, float]:
    east = (lng - origin_lng) * METERS_PER_DEG_LNG * math.cos(math.radians(origin_lat))
    north = (lat - origin_lat) * METERS_PER_DEG_LAT
    return east, north


def solve(matrix: list[list[float]], vector: list[float]) -> list[float]:
    size = len(vector)
    scale = max((abs(value) for row in matrix for value in row), default=1.0) or 1.0
    rows = [matrix[i][:] + [vector[i]] for i in range(size)]
    for column in range(size):
        pivot = max(range(column, size), key=lambda r: abs(rows[r][column]))
        if abs(rows[pivot][column]) < 1e-8 * scale:
            raise ValueError("The control points must not lie on a single line")
        rows[column], rows[pivot] = rows[pivot], rows[column]
        for r in range(column + 1, size):
            factor = rows[r][column] / rows[column][column]
            for c in range(column, size + 1):
                rows[r][c] -= factor * rows[column][c]
    result = [0.0] * size
    for r in range(size - 1, -1, -1):
        known = sum(rows[r][c] * result[c] for c in range(r + 1, size))
        result[r] = (rows[r][size] - known) / rows[r][r]
    return result


def fit_calibration(points: list[tuple[float, float, float, float]]) -> dict[str, Any]:
    count = len(points)
    origin_lat = sum(point[0] for point in points) / count
    origin_lng = sum(point[1] for point in points) / count

    rows = []
    for lat, lng, x, y in points:
        east, north = to_local(lat, lng, origin_lat, origin_lng)
        rows.append((east, north, x, y))

    matrix = [[0.0] * 3 for _ in range(3)]
    vector_x = [0.0] * 3
    vector_y = [0.0] * 3
    for east, north, x, y in rows:
        basis = (east, north, 1.0)
        for i in range(3):
            for j in range(3):
                matrix[i][j] += basis[i] * basis[j]
            vector_x[i] += basis[i] * x
            vector_y[i] += basis[i] * y

    a, b, c = solve(matrix, vector_x)
    d, e, f = solve(matrix, vector_y)

    determinant = abs(a * e - b * d)
    if determinant < 1e-12:
        raise ValueError("The control points do not define a usable scale")
    meters_per_unit = 1.0 / math.sqrt(determinant)

    squared = 0.0
    for east, north, x, y in rows:
        squared += (a * east + b * north + c - x) ** 2 + (d * east + e * north + f - y) ** 2
    rmse = math.sqrt(squared / count) * meters_per_unit

    return {
        "meters_per_unit": round(meters_per_unit, 4),
        "origin": {"lat": origin_lat, "lng": origin_lng},
        "affine": [a, b, c, d, e, f],
        "rmse_m": round(rmse, 2),
        "points": count,
        "control_points": [
            {"lat": lat, "lng": lng, "x": x, "y": y} for lat, lng, x, y in points
        ],
    }


def apply_calibration(georef: dict[str, Any], lat: float, lng: float) -> tuple[float, float]:
    origin = georef["origin"]
    east, north = to_local(lat, lng, origin["lat"], origin["lng"])
    a, b, c, d, e, f = georef["affine"]
    return a * east + b * north + c, d * east + e * north + f