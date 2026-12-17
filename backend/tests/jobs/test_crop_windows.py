"""A crop must stay within the original and one bounded inference tile."""

import pytest
from rasterio.windows import Window
from rescuevision_api.jobs.damage import InvalidAnalysisError, _windows


def test_fractional_crop_covers_edge_pixels() -> None:
    assert list(_windows(40, 30, Window(1.2, 2.7, 10.1, 5.1))) == [Window(1, 2, 11, 6)]
    assert list(_windows(1025, 20, None)) == [Window(0, 0, 1024, 20), Window(1024, 0, 1, 20)]


@pytest.mark.parametrize("crop", [Window(-1, 0, 2, 2), Window(0, 0, 1025, 2), Window(0, 19, 2, 2)])
def test_outside_or_oversized_crop_refused(crop: Window) -> None:
    with pytest.raises(InvalidAnalysisError):
        list(_windows(2048, 20, crop))
