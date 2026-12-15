"""Rule C4: public component names stay stable.

When two models share a class name, FastAPI names both after their modules
(``rescuevision_api__<module>__<Name>``), which silently renames a component
the clients already use. New models get distinct domain names instead
(``CaseAssign``, not a second ``Assign``). The names below were published on
``dev`` before this rule; clients reference some of them, so renaming them is
its own coordinated contract change.
"""

from __future__ import annotations

import json

from tests.fixtures.contract_tools import CONTRACT

PUBLISHED_QUALIFIED = frozenset(
    {
        "rescuevision_api__core__inputs__Point",
        "rescuevision_api__core__pagination__Page_Alert___1",
        "rescuevision_api__core__pagination__Page_Alert___2",
        "rescuevision_api__core__pagination__Page_Summary___1",
        "rescuevision_api__core__pagination__Page_Summary___2",
        "rescuevision_api__core__upload_models__Accepted",
        "rescuevision_api__hazards__schemas__Alert",
        "rescuevision_api__hazards__schemas__Detail",
        "rescuevision_api__hazards__schemas__Edit",
        "rescuevision_api__hazards__schemas__Point",
        "rescuevision_api__hazards__schemas__Reported",
        "rescuevision_api__hazards__schemas__Resolution",
        "rescuevision_api__hazards__schemas__Zone",
        "rescuevision_api__identity__router__AgencyOut",
        "rescuevision_api__identity__router__admin__AgencyOut",
        "rescuevision_api__incidents__field_models__Accepted",
        "rescuevision_api__incidents__field_models__Alert",
        "rescuevision_api__incidents__field_models__Receipt",
        "rescuevision_api__incidents__field_models__Resolution",
        "rescuevision_api__incidents__mission_models__Detail",
        "rescuevision_api__incidents__mission_models__Edit",
        "rescuevision_api__incidents__mission_models__Receipt",
        "rescuevision_api__incidents__schemas__Detail",
        "rescuevision_api__incidents__schemas__Summary",
        "rescuevision_api__incidents__schemas__Zone",
        "rescuevision_api__roads__schemas__Accepted",
        "rescuevision_api__roads__schemas__Detail",
        "rescuevision_api__roads__schemas__Reported",
        "rescuevision_api__routing__schemas__Detail",
        "rescuevision_api__routing__schemas__Summary",
    }
)


def test_no_new_module_qualified_schema_names() -> None:
    names = json.loads(CONTRACT.read_text())["components"]["schemas"]
    qualified = {name for name in names if "__" in name}
    assert qualified - PUBLISHED_QUALIFIED == set(), (
        "rename the new model to a distinct domain name"
    )
    assert PUBLISHED_QUALIFIED - qualified == set(), "a published component name disappeared"
