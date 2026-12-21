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
import re
import textwrap
from collections.abc import Iterator
from dataclasses import dataclass
from http import HTTPStatus
from pathlib import Path

import pytest
from rescuevision_api.core import errors, problems, refusals

SOURCE = Path(problems.__file__).resolve().parents[1]
REPO = SOURCE.parents[2]
CONTRACT = REPO / "contracts" / "problems.json"
MIGRATIONS = REPO / "database" / "migrations"
DB_RAISE = re.compile(r"ERRCODE\s*=\s*'RV(\d{3})'\s*,\s*MESSAGE\s*=\s*'([a-z0-9_]+)'")


def _subclasses(base: type[errors.AppError]) -> Iterator[type[errors.AppError]]:
    yield base
    for sub in base.__subclasses__():
        yield from _subclasses(sub)


ERROR_CLASSES: dict[str, type[errors.AppError]] = {
    c.__name__: c for c in _subclasses(errors.AppError)
}

# Calls that pass a code chosen at run time, and where those codes come from:
# (file, function, the code expression as written). Any other unreadable code
# fails the scan, even in the same function.
DYNAMIC_SITES: dict[tuple[str, str, str], str] = {
    (
        "core/errors.py",
        "_app_error",
        "exc.problem_code",
    ): "relays an AppError, whose code is scanned where it is raised",
    ("core/errors.py", "_http_error", "code"): "maps Starlette statuses through _HTTP_CODES",
    ("core/middleware.py", "__call__", "*refusal"): "relays _declared_length_problem (scanned)",
    ("identity/service/__init__.py", "_check_password_policy", "problem"): "relays policy_problem",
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
    site: tuple[str, str, str]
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


def _module_of(path: Path) -> str:
    return ".".join(("rescuevision_api", *path.relative_to(SOURCE).with_suffix("").parts))


def _all_constants() -> dict[str, dict[str, str]]:
    """Module-level string constants, by module, for imported and ``module.NAME`` uses."""
    return {
        _module_of(path): _module_strings(ast.parse(path.read_text(encoding="utf-8")))
        for path in SOURCE.rglob("*.py")
    }


@dataclass
class _Imports:
    """What the names in one file refer to."""

    modules: dict[str, str]  # local name -> module
    names: dict[str, tuple[str, str]]  # local name -> (module, name)
    errors: dict[str, type[errors.AppError]]  # local name -> API error class


def _from_import(node: ast.ImportFrom, shared: dict[str, dict[str, str]], found: _Imports) -> None:
    if node.module is None:
        return
    for alias in node.names:
        local = alias.asname or alias.name
        dotted = f"{node.module}.{alias.name}"
        if dotted in shared:
            found.modules[local] = dotted
        else:
            found.names[local] = (node.module, alias.name)
        if alias.name in ERROR_CLASSES:
            found.errors[local] = ERROR_CLASSES[alias.name]


def _error_alias(node: ast.Assign, found: _Imports) -> None:
    """A module-level name bound to an error class is that class."""
    if isinstance(node.value, ast.Name) and node.value.id in ERROR_CLASSES:
        for target in node.targets:
            if isinstance(target, ast.Name):
                found.errors[target.id] = ERROR_CLASSES[node.value.id]


def _imports(tree: ast.Module, shared: dict[str, dict[str, str]]) -> _Imports:
    found = _Imports({}, {}, dict(ERROR_CLASSES))
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.modules.update({a.asname: a.name for a in node.names if a.asname is not None})
        elif isinstance(node, ast.ImportFrom):
            _from_import(node, shared, found)
        elif isinstance(node, ast.Assign):
            _error_alias(node, found)
    return found


class _Scanner(ast.NodeVisitor):
    def __init__(
        self,
        relative: str,
        constants: dict[str, str],
        shared: dict[str, dict[str, str]],
        imports: _Imports,
    ) -> None:
        self.relative = relative
        self.constants = constants
        self.shared = shared
        self.imports = imports
        self.function = "<module>"
        self.uses: list[Use] = []
        self.dynamic: list[Dynamic] = []

    # -- resolving expressions

    def _string(self, node: ast.expr) -> str | None:
        """The code an expression names, or None when the source cannot tell."""
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return node.value
        if isinstance(node, ast.Name):
            if node.id in self.constants:
                return self.constants[node.id]
            module, name = self.imports.names.get(node.id, ("", ""))
            return self.shared.get(module, {}).get(name)
        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
            owner = node.value.id
            if owner in self.imports.errors and node.attr == "code":
                return self.imports.errors[owner].code
            if owner in self.imports.modules:
                return self.shared.get(self.imports.modules[owner], {}).get(node.attr)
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

    def _record(
        self, node: ast.AST, code_node: ast.expr | None, code: str | None, status: int | None
    ) -> None:
        if code is None or status is None:
            expression = ast.unparse(code_node) if code_node is not None else ast.unparse(node)
            self.dynamic.append(
                Dynamic((self.relative, self.function, expression), self._where(node))
            )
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
                code_node = ret.value.elts[1]
                self._record(
                    ret, code_node, self._string(code_node), self._status(ret.value.elts[0])
                )
            else:
                self._record(ret, ret.value, self._string(ret.value), status)

    def visit_Call(self, node: ast.Call) -> None:
        func = node.func
        if isinstance(func, ast.Name):
            error = self.imports.errors.get(func.id)
            name = func.id
        else:
            name = getattr(func, "attr", "")
            error = ERROR_CLASSES.get(name)
        if error is not None:
            self._error(node, error)
        elif name == "problem_response" and self.function != "problem_response":
            self._problem_response(node)
        self.generic_visit(node)

    def _argument(self, node: ast.Call, keyword: str, position: int) -> ast.expr | None:
        for item in node.keywords:
            if item.arg == keyword:
                return item.value
        starred = next((arg for arg in node.args if isinstance(arg, ast.Starred)), None)
        if starred is not None:
            # Unknowable from the source: recorded as dynamic.
            return starred
        expanded = next((item for item in node.keywords if item.arg is None), None)
        if expanded is not None:
            # **mapping may hold the code: recorded as dynamic.
            return ast.Starred(value=expanded.value, ctx=ast.Load())
        return node.args[position] if len(node.args) > position else None

    def _error(self, node: ast.Call, error: type[errors.AppError]) -> None:
        # RateLimitedError(retry_after_s, code): its code comes second.
        position = 1 if issubclass(error, errors.RateLimitedError) else 0
        code_node = self._argument(node, "code", position)
        if code_node is None or (isinstance(code_node, ast.Constant) and code_node.value is None):
            self.uses.append(Use(error.code, frozenset({int(error.status)}), self._where(node)))
            return
        self._record(node, code_node, self._string(code_node), int(error.status))

    def _problem_response(self, node: ast.Call) -> None:
        status_node = self._argument(node, "status", 0)
        code_node = self._argument(node, "code", 1)
        if status_node is None or code_node is None:
            self._record(node, code_node, None, None)
            return
        self._record(node, code_node, self._string(code_node), self._status(status_node))


def _scan(relative: str, text: str, shared: dict[str, dict[str, str]]) -> _Scanner:
    tree = ast.parse(text)
    scanner = _Scanner(relative, _module_strings(tree), shared, _imports(tree, shared))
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
    uses += _scan_migrations()
    return uses, dynamic


def _scan_migrations() -> list[Use]:
    found: list[Use] = []
    for path in sorted(MIGRATIONS.glob("*.sql")):
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            for status, code in DB_RAISE.findall(line):
                found.append(Use(code, frozenset({int(status)}), f"{path.name}:{lineno}"))
    return found


def _all_codes() -> set[str]:
    return {use.code for use in _scan_source()[0]}


def test_database_refusal_codes_match_migrations() -> None:
    migration_codes = {use.code for use in _scan_migrations()}
    assert migration_codes == refusals.DATABASE_CODES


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
    assert [d.site[2] for d in scanner.dynamic] == [
        "variable",
        "'a' if cond else 'b'",
        "f'{field}_bad'",
        "*retry",
    ]
    assert {d.site[:2] for d in scanner.dynamic} == {("sample.py", "dynamic_ones")}


EVASIONS = textwrap.dedent(
    """
    from rescuevision_api.core.errors import ConflictError as Clash
    from rescuevision_api.core import access
    from rescuevision_api.core.access import INCIDENT_NOT_FOUND as HIDDEN
    import rescuevision_api.core.access as acc
    Again = ConflictError

    def handler(obj, kwargs):
        raise Clash("aliased_code")
        raise Again("assigned_alias_code")
        raise NotFoundError(access.INCIDENT_NOT_FOUND)
        raise NotFoundError(acc.INCIDENT_NOT_FOUND)
        raise NotFoundError(HIDDEN)
        raise ConflictError(**{"code": "expanded"})
        raise ConflictError(**kwargs)
        raise NotFoundError(obj.CODE)
        raise NotFoundError(access.NOT_A_CONSTANT)
    """
)
SHARED = {"rescuevision_api.core.access": {"INCIDENT_NOT_FOUND": "incident_not_found"}}


def test_the_scanner_sees_through_aliases_and_module_imports() -> None:
    scanner = _scan("sample.py", EVASIONS, SHARED)
    found = {(use.code, *use.statuses) for use in scanner.uses}
    assert found == {
        ("aliased_code", 409),
        ("assigned_alias_code", 409),
        ("incident_not_found", 404),
    }
    assert len([u for u in scanner.uses if u.code == "incident_not_found"]) == 3


def test_expansions_and_unknown_attributes_are_dynamic_not_defaults() -> None:
    # O5 (retest): **{"code": ...} once counted as the default "conflict", and
    # obj.CODE resolved to any module's CODE.
    scanner = _scan("sample.py", EVASIONS, SHARED | {"elsewhere": {"CODE": "unrelated"}})
    assert [d.site[2] for d in scanner.dynamic] == [
        "*{'code': 'expanded'}",
        "*kwargs",
        "obj.CODE",
        "access.NOT_A_CONSTANT",
    ]
    assert "conflict" not in {use.code for use in scanner.uses}


def test_an_allowed_dynamic_site_does_not_cover_another_call_in_it() -> None:
    source = textwrap.dedent(
        """
        async def _app_error(request, exc):
            problem_response(exc.status, exc.problem_code, None)
            raise ConflictError(request.query_params["code"])
        """
    )
    scanner = _scan("core/errors.py", source, {})
    sites = {d.site for d in scanner.dynamic}
    assert ("core/errors.py", "_app_error", "exc.problem_code") in DYNAMIC_SITES
    assert sites - DYNAMIC_SITES.keys() == {
        ("core/errors.py", "_app_error", "request.query_params['code']")
    }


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
