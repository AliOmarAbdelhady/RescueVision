"""The problem catalogue: every ``code`` the API can answer with (X2, step 2.4).

Each problem body carries a stable ``code`` and ``message_key = errors.<code>``,
which the web and mobile apps translate (English and Arabic, W3). This module
lists every code with the statuses it comes with and what it means, and is
committed as ``contracts/problems.json`` so the clients can check that each
key is translated. A test scans the source and fails when a raised code is
missing here or a listed code is no longer raised.

    uv run rescuevision-problems ../contracts/problems.json           # write
    uv run rescuevision-problems --check ../contracts/problems.json   # drift gate
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Final


@dataclass(frozen=True, slots=True)
class Problem:
    statuses: tuple[int, ...]
    meaning: str


_ENTRIES: dict[str, Problem] = {
    # Generic, one per error class and HTTP status.
    "bad_request": Problem((400,), "The request is malformed."),
    "unauthenticated": Problem((401,), "No valid session: sign in again."),
    "forbidden": Problem((403,), "The request is not allowed."),
    "not_found": Problem((404,), "Nothing here, or nothing you may see."),
    "method_not_allowed": Problem((405,), "This method is not allowed here."),
    "conflict": Problem((409,), "The request conflicts with the current state."),
    "payload_too_large": Problem((413,), "The request body is too large."),
    "unsupported_media_type": Problem((415,), "The request body has the wrong media type."),
    "invalid_input": Problem((422,), "A field is missing, unknown or out of bounds."),
    "rate_limited": Problem((429,), "Too many requests: wait for Retry-After."),
    "internal_error": Problem((500,), "Something went wrong on our side."),
    "unavailable": Problem((503,), "The service is busy or a dependency is down."),
    "not_ready": Problem((503,), "The API is up but a dependency is not ready (readiness probe)."),
    "http_error": Problem((400, 404, 405, 406, 409), "Another HTTP error."),
    # Sign-in and sessions (step 2.2).
    "invalid_credentials": Problem((401,), "The e-mail or password is wrong."),
    "invalid_token": Problem((401,), "The link or token is invalid, used or expired."),
    "account_locked": Problem(
        (401, 403), "Too many failed sign-ins: the account is locked for a while."
    ),
    "account_inactive": Problem((403,), "The account is not active."),
    "origin_not_allowed": Problem((403,), "A browser write that did not come from the console."),
    "current_password_required": Problem((422,), "Changing the password needs the current one."),
    "current_password_wrong": Problem((403,), "The current password is wrong."),
    "new_password_required": Problem((422,), "A current password was sent without a new one."),
    "password_too_short": Problem((422,), "The password has fewer than 12 characters."),
    "password_too_long": Problem((422,), "The password has more than 128 characters."),
    "password_too_common": Problem((422,), "The password is too common or too simple."),
    "busy": Problem((503,), "Too many sign-ins at once: try again shortly."),
    # Idempotency keys (step 2.5).
    "idempotency_key_required": Problem((422,), "This command needs an Idempotency-Key header."),
    "idempotency_key_invalid": Problem(
        (422,), "The Idempotency-Key must be 1 to 128 printable ASCII characters."
    ),
    "idempotency_key_reused": Problem(
        (409,), "This Idempotency-Key was already used for a different request."
    ),
    "idempotency_key_expired": Problem(
        (409,), "This Idempotency-Key is older than 7 days: send the command with a new key."
    ),
    "idempotency_request_in_progress": Problem(
        (409,), "The first request with this Idempotency-Key is still running: retry later."
    ),
    # Authorization and scope (step 2.3). Outsiders get 404 so ids do not leak.
    "permission_denied": Problem((403,), "Your role does not have this permission."),
    "incident_lead_required": Problem((403,), "Only a commander of the lead agency may do this."),
    "incident_closed": Problem((409,), "This incident is closed."),
    "incident_lead_cannot_withdraw": Problem(
        (409,), "The lead agency cannot leave its own incident. Close it instead."
    ),
    "incident_overlap_undisclosed": Problem(
        (409,),
        "Another live operation, which you may not see, covers part of this area. Ask your "
        "control room to coordinate, or confirm the overlap.",
    ),
    "staff_not_assignable": Problem(
        (409,), "Only an active analyst or responder of your own agency can be assigned."
    ),
    "assignment_expiry_past": Problem((422,), "The end of access must be in the future."),
    "assignment_exists": Problem((409,), "This person already has access or an open offer."),
    "assignment_not_found": Problem((404,), "No such assignment in your agency's roster."),
    "assignment_changed": Problem((409,), "The assignment changed: reload it and try again."),
    "assignment_closed": Problem((409,), "This assignment has already ended."),
    "assignee_access_missing": Problem(
        (409,), "Someone this mission would reach has no access to the incident."
    ),
    "invitation_not_found": Problem((404,), "No such invitation for you or your agency."),
    "incident_overlap": Problem((409,), "Confirm the overlap with a visible incident."),
    "incident_status_unchanged": Problem((409,), "This incident already has the requested status."),
    "agency_not_invitable": Problem((409,), "The agency cannot be invited to this incident."),
    "invitation_not_open": Problem((409,), "There is no pending invitation."),
    "support_not_participating": Problem((409,), "No open or active support participation exists."),
    "zone_outside_incident": Problem((422,), "The geometry must be valid and inside the incident."),
    "zone_not_found": Problem((404,), "No such zone in this incident."),
    "sos_transition": Problem((409,), "This SOS cannot make that transition."),
    "mission_transition": Problem((409,), "This mission status change is not allowed."),
    "assignment_unavailable": Problem((409,), "The assignment is unavailable or already exists."),
    "assignment_not_pending": Problem(
        (409,), "This assignment is no longer pending or is not yours."
    ),
    "cancellation_note_required": Problem(
        (422,), "Cancelling an active mission requires a reason."
    ),
    "mission_target_invalid": Problem((422,), "The target must be inside this incident."),
    "mission_cancel_forbidden": Problem(
        (403,), "Only an owning commander may cancel this mission."
    ),
    "incident_not_found": Problem((404,), "No such incident, or you do not take part in it."),
    "incident_read_only": Problem(
        (403,), "You can see this incident but not act in it (historical, or platform admin)."
    ),
    "mission_not_found": Problem((404,), "No such mission, or it is not assigned to you."),
    "not_authoring_agency": Problem(
        (403,), "Only the agency that wrote this record may change it."
    ),
    # Live updates (step 2.7).
    "not_acceptable": Problem(
        (406,), "Ask for text/event-stream, or send ?since= to catch up as JSON."
    ),
    "too_many_streams": Problem(
        (429,), "You already have the most live streams allowed: close one first."
    ),
    "device_unavailable": Problem((409,), "This device cannot be registered."),
    "building_missing": Problem((404,), "Building not found."),
    "invalid_footprint": Problem((422,), "A valid footprint within the incident is required."),
    "assessment_not_pending": Problem((409,), "No pending assessment matches this building."),
    "estimate_unavailable": Problem(
        (409,), "Check the confirmed grade, floors and matching price inputs."
    ),
    "profile_exists": Problem((409,), "A price profile already uses this name."),
    "profile_missing": Problem((404,), "Cost profile not found."),
    "model_missing": Problem((404,), "The selected model was not found."),
    "model_version_exists": Problem((409,), "That model version is already registered."),
    "model_active": Problem((409,), "An active model cannot be edited."),
    "model_incomplete": Problem(
        (409,), "The model needs weights, a digest and evaluation metrics."
    ),
    "capture_missing": Problem((404,), "The capture session was not found."),
    "image_missing": Problem((404,), "The image was not found."),
    "image_in_analysis": Problem((409,), "An analysis already uses this image."),
    "image_position_known": Problem((409,), "This image already has a position."),
    "image_excluded": Problem((409,), "This image is already left out."),
    "upload_not_found": Problem((404,), "No matching upload or open capture session."),
    "upload_parts_invalid": Problem((422,), "Supply the complete ordered list of parts."),
    "upload_incomplete": Problem((409,), "The object is missing or incomplete."),
    "upload_closed": Problem((409,), "This upload has expired or already completed."),
    "device_not_found": Problem((404,), "No registered device with this ID."),
    "utility_signature_invalid": Problem(
        (401,), "The feed signature is missing, wrong, too old or already used."
    ),
    "utility_asset_not_owned": Problem(
        (403,), "The operator does not own every asset in this update. Nothing changed."
    ),
    "hazard_rule_exists": Problem((409,), "This hazard rule code is in use."),
    "hazard_rule_missing": Problem((404,), "The hazard rule was not found."),
    "detection_not_found": Problem((404,), "The detection was not found."),
    "case_missing": Problem((404,), "The assistance case was not found."),
    "case_reference_missing": Problem((404,), "The linked record was not found in this scope."),
    "case_track_conflict": Problem((409,), "Check track evidence and nearby or linked cases."),
    "case_transition_invalid": Problem((409,), "The case cannot be changed in this state."),
    "case_transport_invalid": Problem((422,), "Transport requires a receiving facility."),
    "facility_missing": Problem((404,), "The facility was not found."),
    "facility_capacity_invalid": Problem((422,), "Available capacity exceeds total capacity."),
    "track_not_found": Problem((404,), "The track was not found."),
    "media_missing": Problem((404,), "The media file was not found."),
    "citizen_request_missing": Problem((404,), "The help request was not found."),
    "citizen_request_decided": Problem((409,), "This request already has an outcome."),
    "citizen_link_invalid": Problem(
        (409,), "The selected case or original request cannot be linked."
    ),
    "citizen_missing": Problem((404,), "The citizen account was not found."),
    "citizen_block_unchanged": Problem((409,), "The account is already in that state."),
    "citizen_blocked": Problem((403,), "This account cannot submit requests."),
    "otp_unavailable": Problem((503,), "The SMS provider is unavailable."),
    "alert_not_found": Problem((404,), "The alert was not found."),
    "alert_transition": Problem((409,), "The alert cannot enter that state."),
    "hazard_not_found": Problem((404,), "The hazard was not found."),
    "asset_not_found": Problem((404,), "The asset was not found."),
    "hazard_transition": Problem((409,), "The hazard cannot enter that state."),
    "route_not_found": Problem((404,), "The route was not found."),
    "route_context_missing": Problem((404,), "No eligible vehicle, mission or nearby road node."),
    "route_changed": Problem((409,), "The proposed route is no longer available."),
    "routing_busy": Problem((503,), "Route planning exceeded its time budget."),
    "road_not_found": Problem((404,), "The road segment was not found."),
    "road_hazard_closed": Problem((409,), "An active hazard controls this segment."),
    "road_import_missing": Problem((409,), "An accepted base map is required."),
    "queue_full": Problem((503,), "The heavy job queue is full."),
    "raster_source_invalid": Problem(
        (409,), "Check the accepted file, digest, session and bounds."
    ),
    "export_too_large": Problem((413,), "Select a smaller area for export."),
    "report_transition_invalid": Problem(
        (409,), "The report is in the wrong state for this operation."
    ),
    "report_recipient_missing": Problem((404,), "A receiving agency is missing or inactive."),
    "report_title_restricted": Problem(
        (403,), "Only someone who may approve reports changes the title of a draft."
    ),
    "embedding_missing": Problem((404,), "An eligible embedding was not found."),
    "mfa_code_invalid": Problem((409,), "The authenticator code is not current."),
    "mfa_setup_unavailable": Problem((409,), "Enrollment is unavailable or expired."),
    "mfa_enrollment_required": Problem((403,), "Complete authenticator enrollment first."),
    "report_missing": Problem((404,), "The report was not found."),
    "report_pdf_missing": Problem((404,), "The report PDF is unavailable."),
    "report_scope_missing": Problem((404,), "The zone or mission was not found."),
    "job_missing": Problem((404,), "The processing job was not found."),
    "job_type_disabled": Problem((409,), "This job type is unavailable."),
    "task_disabled": Problem((409,), "The requested model or task is unavailable."),
    "vision_input_missing": Problem(
        (409,), "Vision requires 1 to 512 located images at 5 cm per pixel or better."
    ),
    "analysis_input_missing": Problem((409,), "A georeferenced post-event raster is required."),
    "job_not_failed": Problem((409,), "Only a failed job can be retried."),
    "streams_full": Problem((503,), "The server has no room for another live stream right now."),
    # Agencies and users (step 3.1).
    "team_not_found": Problem((404,), "No visible team with this ID."),
    "vehicle_not_found": Problem((404,), "No visible vehicle with this ID."),
    "responder_not_found": Problem((404,), "No active responder in your agency with this ID."),
    "team_name_taken": Problem((409,), "This agency already has a team with this name."),
    "call_sign_taken": Problem((409,), "This agency already has a vehicle with this call sign."),
    "already_on_team": Problem((409,), "The responder already belongs to an active team."),
    "membership_inactive": Problem((409,), "The responder has no active membership in this team."),
    "preset_not_found": Problem((404,), "No preset for this agency and role."),
    "agency_not_found": Problem((404,), "No such agency."),
    "agency_not_managed": Problem((403,), "You may manage only your own agency and its users."),
    "agency_field_forbidden": Problem(
        (403,), "Only the platform admin changes an agency's type or turns it off."
    ),
    "agency_name_taken": Problem((409,), "Another agency already has this name."),
    "agency_parent_unknown": Problem((422,), "The parent agency does not exist."),
    "agency_parent_loop": Problem((409,), "That parent agency would make a loop."),
    "agency_unknown": Problem((422,), "The agency does not exist."),
    "agency_inactive": Problem((409,), "The agency is turned off: nobody can be invited to it."),
    "agency_required": Problem((422,), "Name the agency the new user, team or vehicle belongs to."),
    "invalid_geometry": Problem((422,), "The area's rings cross themselves or are not valid."),
    "user_not_found": Problem((404,), "No such user, or one you may not see."),
    "user_not_managed": Problem((403,), "You may not manage this user."),
    "email_taken": Problem((409,), "Another account already uses this e-mail."),
    "role_unknown": Problem((422,), "No such role."),
    "role_not_assignable": Problem(
        (403,), "Only the platform admin gives the platform admin role."
    ),
    "role_scope_mismatch": Problem(
        (422,), "A platform role has no agency, and an agency role needs one."
    ),
    "cannot_change_own_role": Problem((409,), "You cannot change your own role."),
    "cannot_suspend_self": Problem((409,), "You cannot suspend yourself."),
    "user_already_suspended": Problem((409,), "The user is already suspended."),
    "user_not_suspended": Problem((409,), "Only a suspended user can be reactivated."),
    "user_not_invited": Problem((409,), "The user has already accepted the invitation."),
    # Bulk ingest (docs/ingest-plan/06-api-and-events.md).
    "batch_not_found": Problem((404,), "No visible ingest batch with this ID."),
    "batch_revision_conflict": Problem(
        (409,), "The ingest batch changed meanwhile; reload and retry."
    ),
    "batch_state_invalid": Problem(
        (409,), "This action is not allowed in the batch's current state."
    ),
    "batch_limit_exceeded": Problem(
        (422,), "The request exceeds the batch file or byte admission limit."
    ),
    "file_not_found": Problem((404,), "No file with this ID in this batch."),
    "file_generation_mismatch": Problem(
        (409,), "The upload generation is stale; refresh the file state."
    ),
    "step_not_retryable": Problem(
        (409,), "Only a failed step at its current attempt may be retried."
    ),
    "batch_resume_blocked": Problem(
        (409,), "No waiting step is unblocked yet; required models or inputs are still missing."
    ),
    "proposal_not_found": Problem((404,), "No proposal with this ID in this batch."),
    "proposal_version_conflict": Problem(
        (409,), "The proposal was reviewed meanwhile; reload and retry."
    ),
    # Lists (step 2.4).
    "invalid_cursor": Problem(
        (422,), "The page cursor was altered, or belongs to another list or filter."
    ),
}

PROBLEMS: Final[Mapping[str, Problem]] = MappingProxyType(_ENTRIES)


def document() -> dict[str, dict[str, object]]:
    return {
        code: {
            "statuses": list(problem.statuses),
            "message_key": f"errors.{code}",
            "meaning": problem.meaning,
        }
        for code, problem in sorted(PROBLEMS.items())
    }


def render() -> str:
    return json.dumps(document(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="rescuevision-problems",
        description="Write the problem catalogue, or check the committed one matches the code.",
    )
    parser.add_argument("path", type=Path, help="normally ../contracts/problems.json")
    parser.add_argument("--check", action="store_true", help="exit 1 if the file differs")
    args = parser.parse_args(argv)
    path: Path = args.path
    expected = render()
    if not args.check:
        path.write_text(expected, encoding="utf-8")
        return 0
    if not path.exists():
        sys.stderr.write(f"{path} is missing; write it with rescuevision-problems {path}\n")
        return 1
    if path.read_text(encoding="utf-8") != expected:
        sys.stderr.write(f"{path} differs from the code; regenerate it\n")
        return 1
    return 0
