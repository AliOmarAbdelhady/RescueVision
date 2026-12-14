"""The problem catalogue lists exactly the codes the API can answer with (step 2.4, X2).

The source is scanned for every place a problem code is chosen: an API error
(any ``AppError`` subclass) or ``problem_response``, with the code given by
position or by keyword. Each use must name its code as a string literal or a
module constant, so the scan sees it; a code chosen at run time is allowed
only at the few sites in ``DYNAMIC_SITES``, each saying where its codes come
from. Every use's HTTP status must be one the catalogue lists for its code.
"""

from __future__ import annotations

import ast
import textwrap
from collections.abc import Iterator
from dataclasses import dataclass
from http import HTTPStatus
from pathlib import Path

import pytest
from rescuevision_api.core import errors, problems

SOURCE = Path(problems.__file__).resolve().parents[1]
CONTRACT = SOURCE.parents[2] / "contracts" / "problems.json"


def _subclasses(base: type[errors.AppError]) -> Iterator[type[errors.AppError]]:
    yield base
    for sub in base.__subclasses__():
        yield from _subclasses(sub)


ERROR_CLASSES: dict[str, type[errors.AppError]] = {
    c.__name__: c for c in _subclasses(errors.AppError)
}

# Sites that pass a code chosen at run time, and where those codes come from.
DYNAMIC_SITES: dict[tuple[str, str], str] = {
    (
        "core/errors.py",
        "_app_error",
    ): "relays an AppError, whose code is scanned where it is raised",
    ("core/errors.py", "_http_error"): "maps Starlette statuses through _HTTP_CODES (scanned)",
    ("core/middleware.py", "__call__"): "relays _declared_length_problem (scanned below)",
    ("identity/service.py", "_check_password_policy"): "relays policy_problem (scanned below)",
}
# Functions whose return values are problem codes: the status they are sent
# with, or None when they return (status, code) pairs.
CODE_RETURNING: dict[str, int | None] = {"policy_problem": 422, "_declared_length_problem": None}


@dataclass(frozen=True, slots=True)
class Use:
    code: str
    statuses: frozenset[int]
    where: str


@dataclass(frozen=True, slots=True)
class Dynamic:
    site: tuple[str, str]
    where: str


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


def _all_constants() -> dict[str, str]:
    """Module-level string constants of every source file, for ``module.NAME`` uses."""
    found: dict[str, str] = {}
    for path in SOURCE.rglob("*.py"):
        found |= _module_strings(ast.parse(path.read_text(encoding="utf-8")))
    return found


class _Scanner(ast.NodeVisitor):
    def __init__(self, relative: str, constants: dict[str, str], shared: dict[str, str]) -> None:
        self.relative = relative
        self.constants = constants
        self.shared = shared
        self.function = "<module>"
        self.uses: list[Use] = []
        self.dynamic: list[Dynamic] = []

    # -- resolving expressions

    def _string(self, node: ast.expr) -> str | None:
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return node.value
        if isinstance(node, ast.Name):
            return self.constants.get(node.id)
        if isinstance(node, ast.Attribute):
            owner = node.value
            if isinstance(owner, ast.Name) and owner.id in ERROR_CLASSES and node.attr == "code":
                return ERROR_CLASSES[owner.id].code
            return self.shared.get(node.attr)
        return None

    @staticmethod
    def _status(node: ast.expr) -> int | None:
        if isinstance(node, ast.Constant) and isinstance(node.value, int):
            return node.value
        if (
            isinstance(node, ast.Attribute)
            and isinstance(node.value, ast.Name)
            and node.value.id == "HTTPStatus"
        ):
            return int(HTTPStatus[node.attr])
        return None

    def _where(self, node: ast.AST) -> str:
        return f"{self.relative}:{getattr(node, 'lineno', 0)} in {self.function}"

    def _record(self, node: ast.AST, code: str | None, status: int | None) -> None:
        if code is None or status is None:
            self.dynamic.append(Dynamic((self.relative, self.function), self._where(node)))
        else:
            self.uses.append(Use(code, frozenset({status}), self._where(node)))

    # -- visiting

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._function(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._function(node)

    def _function(self, node: ast.FunctionDef | ast.AsyncFunctionDef) -> None:
        outer, self.function = self.function, node.name
        if node.name in CODE_RETURNING:
            self._returns(node, CODE_RETURNING[node.name])
        self.generic_visit(node)
        self.function = outer

    def _returns(self, node: ast.FunctionDef | ast.AsyncFunctionDef, status: int | None) -> None:
        for ret in ast.walk(node):
            if not isinstance(ret, ast.Return) or ret.value is None:
                continue
            if isinstance(ret.value, ast.Constant) and ret.value.value is None:
                continue
            if status is None and isinstance(ret.value, ast.Tuple):
                self._record(ret, self._string(ret.value.elts[1]), self._status(ret.value.elts[0]))
            else:
                self._record(ret, self._string(ret.value), status)

    def visit_Call(self, node: ast.Call) -> None:
        func = node.func
        name = func.id if isinstance(func, ast.Name) else getattr(func, "attr", "")
        if name in ERROR_CLASSES:
            self._error(node, ERROR_CLASSES[name])
        elif name == "problem_response" and self.function != "problem_response":
            self._problem_response(node)
        self.generic_visit(node)

    def _argument(self, node: ast.Call, keyword: str, position: int) -> ast.expr | None:
        for item in node.keywords:
            if item.arg == keyword:
                return item.value
        if any(isinstance(arg, ast.Starred) for arg in node.args):
            # Unknowable from the source: recorded as dynamic.
            return ast.Starred(value=ast.Name(id="*", ctx=ast.Load()), ctx=ast.Load())
        return node.args[position] if len(node.args) > position else None

    def _error(self, node: ast.Call, error: type[errors.AppError]) -> None:
        # RateLimitedError(retry_after_s, code): its code comes second.
        position = 1 if issubclass(error, errors.RateLimitedError) else 0
        code_node = self._argument(node, "code", position)
        if code_node is None or (isinstance(code_node, ast.Constant) and code_node.value is None):
            self.uses.append(Use(error.code, frozenset({int(error.status)}), self._where(node)))
            return
        self._record(node, self._string(code_node), int(error.status))

    def _problem_response(self, node: ast.Call) -> None:
        status_node = self._argument(node, "status", 0)
        code_node = self._argument(node, "code", 1)
        if status_node is None or code_node is None:
            self.dynamic.append(Dynamic((self.relative, self.function), self._where(node)))
            return
        self._record(node, self._string(code_node), self._status(status_node))


def _scan(relative: str, text: str, shared: dict[str, str]) -> _Scanner:
    tree = ast.parse(text)
    scanner = _Scanner(relative, _module_strings(tree), shared)
    scanner.visit(tree)
    return scanner


def _scan_source() -> tuple[list[Use], list[Dynamic]]:
    shared = _all_constants()
    uses: list[Use] = []
    dynamic: list[Dynamic] = []
    for path in sorted(SOURCE.rglob("*.py")):
        relative = path.relative_to(SOURCE).as_posix()
        scanner = _scan(relative, path.read_text(encoding="utf-8"), shared)
        uses += scanner.uses
        dynamic += scanner.dynamic
    # Every error class's own code can reach a client through the handler.
    uses += [
        Use(cls.code, frozenset({int(cls.status)}), f"class {name}")
        for name, cls in ERROR_CLASSES.items()
        if cls is not errors.AppError
    ]
    uses.append(Use(errors.AppError.code, frozenset({500}), "class AppError"))
    # Statuses Starlette raises itself, mapped in core.errors.
    uses += [
        Use(code, frozenset({status}), "_HTTP_CODES") for status, code in errors._HTTP_CODES.items()
    ]
    uses.append(Use("http_error", frozenset(), "_http_error fallback"))
    return uses, dynamic


def _all_codes() -> set[str]:
    return {use.code for use in _scan_source()[0]}


def test_every_raised_code_is_in_the_catalogue() -> None:
    missing = _all_codes() - problems.PROBLEMS.keys()
    assert not missing, f"add these to core/problems.py: {sorted(missing)}"


def test_the_catalogue_lists_no_code_that_is_never_raised() -> None:
    stale = problems.PROBLEMS.keys() - _all_codes()
    assert not stale, f"no longer raised, remove from core/problems.py: {sorted(stale)}"


def test_every_use_sends_a_status_the_catalogue_lists_for_its_code() -> None:
    wrong = [
        f"{use.where}: {use.code} sent with {sorted(use.statuses)}, catalogue says "
        f"{sorted(problems.PROBLEMS[use.code].statuses)}"
        for use in _scan_source()[0]
        if use.code in problems.PROBLEMS
        and not use.statuses <= set(problems.PROBLEMS[use.code].statuses)
    ]
    assert not wrong, "\n".join(wrong)


def test_a_code_chosen_at_run_time_appears_only_at_a_documented_site() -> None:
    _, dynamic = _scan_source()
    unexplained = [d.where for d in dynamic if d.site not in DYNAMIC_SITES]
    assert not unexplained, (
        "use a string literal or a module constant for the code, or document the site in "
        f"DYNAMIC_SITES: {unexplained}"
    )
    assert {d.site for d in dynamic} == DYNAMIC_SITES.keys(), "a documented site is gone"


# --- the scanner itself ------------------------------------------------------------

SAMPLE = textwrap.dedent(
    """
    LOCAL = "from_constant"

    def handler(retry, cond, field):
        raise ConflictError(code="keyword_code")
        raise RateLimitedError(60, "rate_positional")
        raise RateLimitedError(60, code="rate_keyword")
        raise RateLimitedError(60)
        raise NotFoundError(LOCAL)
        raise InvalidInputError()
        raise ValueError("not an api error")
        problem_response(409, code="response_keyword", correlation_id=None)
        problem_response(HTTPStatus.NOT_FOUND, InvalidInputError.code, None)

    def dynamic_ones(retry, cond, field):
        variable = "x"
        raise ConflictError(variable)
        raise ConflictError("a" if cond else "b")
        raise ConflictError(f"{field}_bad")
        problem_response(*retry)
    """
)


def test_the_scanner_finds_codes_in_every_spelling() -> None:
    scanner = _scan("sample.py", SAMPLE, {})
    found = {(use.code, *use.statuses) for use in scanner.uses}
    assert found == {
        ("keyword_code", 409),
        ("rate_positional", 429),
        ("rate_keyword", 429),
        ("rate_limited", 429),
        ("from_constant", 404),
        ("invalid_input", 422),
        ("response_keyword", 409),
        ("invalid_input", 404),
    }


def test_the_scanner_reports_every_code_it_cannot_read() -> None:
    scanner = _scan("sample.py", SAMPLE, {})
    assert [d.site for d in scanner.dynamic] == [("sample.py", "dynamic_ones")] * 4


@pytest.mark.parametrize("error", [c for c in ERROR_CLASSES.values() if c is not errors.AppError])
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
