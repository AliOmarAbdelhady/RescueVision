"""The problem catalogue lists exactly the codes the API can answer with (step 2.4, X2)."""

from __future__ import annotations

import ast
from pathlib import Path

import pytest
from rescuevision_api.core import errors, problems

SOURCE = Path(problems.__file__).resolve().parents[1]
CONTRACT = SOURCE.parents[2] / "contracts" / "problems.json"


def _module_strings(tree: ast.Module) -> dict[str, str]:
    found: dict[str, str] = {}
    for node in tree.body:
        targets = (
            node.targets
            if isinstance(node, ast.Assign)
            else [node.target]
            if isinstance(node, ast.AnnAssign)
            else []
        )
        value = getattr(node, "value", None)
        if isinstance(value, ast.Constant) and isinstance(value.value, str):
            found.update({t.id: value.value for t in targets if isinstance(t, ast.Name)})
    return found


def _string(node: ast.expr, constants: dict[str, str]) -> str | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.Name):
        return constants.get(node.id)
    return None


def _from_call(node: ast.Call, constants: dict[str, str]) -> str | None:
    func = node.func
    name = func.id if isinstance(func, ast.Name) else getattr(func, "attr", "")
    if name.endswith("Error") and node.args:
        return _string(node.args[0], constants)
    if name == "problem_response" and len(node.args) > 1:
        return _string(node.args[1], constants)
    return None


def _from_class(node: ast.ClassDef, constants: dict[str, str]) -> set[str]:
    found: set[str] = set()
    for item in node.body:
        if isinstance(item, ast.Assign | ast.AnnAssign):
            targets = item.targets if isinstance(item, ast.Assign) else [item.target]
            named_code = any(isinstance(t, ast.Name) and t.id == "code" for t in targets)
            if named_code and item.value is not None:
                found.add(_string(item.value, constants) or "")
    return found


# Functions whose return values are problem codes.
_CODE_RETURNING = frozenset({"policy_problem", "_declared_length_problem"})


def _from_returns(node: ast.FunctionDef, constants: dict[str, str]) -> set[str]:
    found: set[str] = set()
    for ret in ast.walk(node):
        if isinstance(ret, ast.Return) and ret.value is not None:
            value = ret.value.elts[-1] if isinstance(ret.value, ast.Tuple) else ret.value
            found.add(_string(value, constants) or "")
    return found


def _codes_in(path: Path) -> set[str]:
    """Problem codes ``path`` can produce: error constructor arguments, class
    ``code`` attributes, ``problem_response`` calls, and functions that return
    codes (the password policy, the body-size check)."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    constants = _module_strings(tree)
    codes: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            codes.add(_from_call(node, constants) or "")
        elif isinstance(node, ast.ClassDef):
            codes |= _from_class(node, constants)
        elif isinstance(node, ast.FunctionDef) and node.name in _CODE_RETURNING:
            codes |= _from_returns(node, constants)
    codes.discard("")
    return codes


def _all_codes() -> set[str]:
    codes: set[str] = set()
    for path in SOURCE.rglob("*.py"):
        codes |= _codes_in(path)
    # Statuses Starlette raises itself, mapped in core.errors.
    codes |= set(errors._HTTP_CODES.values())
    codes.add("http_error")
    return codes


def test_every_raised_code_is_in_the_catalogue() -> None:
    missing = _all_codes() - problems.PROBLEMS.keys()
    assert not missing, f"add these to core/problems.py: {sorted(missing)}"


def test_the_catalogue_lists_no_code_that_is_never_raised() -> None:
    stale = problems.PROBLEMS.keys() - _all_codes()
    assert not stale, f"no longer raised, remove from core/problems.py: {sorted(stale)}"


@pytest.mark.parametrize(
    "error",
    [
        errors.InvalidInputError,
        errors.UnauthenticatedError,
        errors.ForbiddenError,
        errors.NotFoundError,
        errors.ConflictError,
        errors.PayloadTooLargeError,
        errors.UnavailableError,
    ],
)
def test_each_error_class_status_is_listed_for_its_code(error: type[errors.AppError]) -> None:
    assert int(error.status) in problems.PROBLEMS[error.code].statuses


def test_codes_are_snake_case_and_meanings_are_sentences() -> None:
    for code, problem in problems.PROBLEMS.items():
        assert code.replace("_", "").isalnum()
        assert code == code.lower()
        assert problem.meaning.endswith(".")
        assert problem.statuses


def test_the_committed_catalogue_matches_the_code(capsys: pytest.CaptureFixture[str]) -> None:
    assert problems.main(["--check", str(CONTRACT)]) == 0, capsys.readouterr().err


def test_a_stale_or_missing_catalogue_fails_the_check(tmp_path: Path) -> None:
    target = tmp_path / "problems.json"
    assert problems.main(["--check", str(target)]) == 1
    assert problems.main([str(target)]) == 0
    assert problems.main(["--check", str(target)]) == 0
    target.write_text("{}\n", encoding="utf-8")
    assert problems.main(["--check", str(target)]) == 1
