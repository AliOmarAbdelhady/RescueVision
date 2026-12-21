// Contract SHA256 caed8c84bc22db4ac839226e29026f24288212c9c7c52ee43e18479014841e3f
export interface paths {
    "/api/v1/admin/agencies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Agency */
        post: operations["create_agency_api_v1_admin_agencies_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/ai-models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Register Model */
        post: operations["register_model_api_v1_admin_ai_models_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/ai-models/{model_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change Model */
        patch: operations["change_model_api_v1_admin_ai_models__model_id__patch"];
        trace?: never;
    };
    "/api/v1/admin/ai-models/{model_id}/activate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Activate Model */
        post: operations["activate_model_api_v1_admin_ai_models__model_id__activate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/audit-log": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Audit Log */
        get: operations["list_audit_log_api_v1_admin_audit_log_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/citizen-requests/unmatched": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Unmatched Requests */
        get: operations["unmatched_requests_api_v1_admin_citizen_requests_unmatched_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/citizen-requests/{request_id}/triage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Triage Request */
        post: operations["triage_request_api_v1_admin_citizen_requests__request_id__triage_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/citizens/{citizen_id}/block": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Block Citizen */
        post: operations["block_citizen_api_v1_admin_citizens__citizen_id__block_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/citizens/{citizen_id}/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Citizen History */
        get: operations["citizen_history_api_v1_admin_citizens__citizen_id__requests_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/citizens/{citizen_id}/unblock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Unblock Citizen */
        post: operations["unblock_citizen_api_v1_admin_citizens__citizen_id__unblock_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/hazard-rules": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Hazard Rule */
        post: operations["create_hazard_rule_api_v1_admin_hazard_rules_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/hazard-rules/{rule_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Hazard Rule */
        patch: operations["edit_hazard_rule_api_v1_admin_hazard_rules__rule_id__patch"];
        trace?: never;
    };
    "/api/v1/agencies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Agencies */
        get: operations["list_agencies_api_v1_agencies_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/agencies/{agency_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Agency */
        get: operations["get_agency_api_v1_agencies__agency_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Agency */
        patch: operations["update_agency_api_v1_agencies__agency_id__patch"];
        trace?: never;
    };
    "/api/v1/ai-models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Model List */
        get: operations["model_list_api_v1_ai_models_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/alerts/active": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Active Alerts */
        get: operations["active_alerts_api_v1_alerts_active_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/invitations/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Accept Invitation */
        post: operations["accept_invitation_api_v1_auth_invitations_accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Login */
        post: operations["login_api_v1_auth_login_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Logout */
        post: operations["logout_api_v1_auth_logout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/mfa/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify Mfa */
        post: operations["verify_mfa_api_v1_auth_mfa_verify_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/password-reset/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm Password Reset */
        post: operations["confirm_password_reset_api_v1_auth_password_reset_confirm_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/password-reset/request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request Password Reset */
        post: operations["request_password_reset_api_v1_auth_password_reset_request_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Refresh */
        post: operations["refresh_api_v1_auth_refresh_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Logout Citizen */
        post: operations["logout_citizen_api_v1_citizen_auth_logout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/auth/otp/request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request Code */
        post: operations["request_code_api_v1_citizen_auth_otp_request_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/auth/otp/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify Code */
        post: operations["verify_code_api_v1_citizen_auth_otp_verify_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Citizen Profile */
        get: operations["citizen_profile_api_v1_citizen_me_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change Language */
        patch: operations["change_language_api_v1_citizen_me_patch"];
        trace?: never;
    };
    "/api/v1/citizen/media/upload-intents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Citizen Upload */
        post: operations["create_citizen_upload_api_v1_citizen_media_upload_intents_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/media/upload-intents/{intent_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Citizen Upload Status */
        get: operations["citizen_upload_status_api_v1_citizen_media_upload_intents__intent_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/media/upload-intents/{intent_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete Citizen Upload */
        post: operations["complete_citizen_upload_api_v1_citizen_media_upload_intents__intent_id__complete_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Requests */
        get: operations["list_requests_api_v1_citizen_requests_get"];
        put?: never;
        /** Request Help */
        post: operations["request_help_api_v1_citizen_requests_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/citizen/requests/{request_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Request Detail */
        get: operations["request_detail_api_v1_citizen_requests__request_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cost-profiles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Cost Profiles */
        get: operations["list_cost_profiles_api_v1_cost_profiles_get"];
        put?: never;
        /** Create Profile */
        post: operations["create_profile_api_v1_cost_profiles_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cost-profiles/{profile_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Cost Profile */
        get: operations["cost_profile_api_v1_cost_profiles__profile_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Profile */
        patch: operations["update_profile_api_v1_cost_profiles__profile_id__patch"];
        trace?: never;
    };
    "/api/v1/facilities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Facilities */
        get: operations["list_facilities_api_v1_facilities_get"];
        put?: never;
        /** Create Facility */
        post: operations["create_facility_api_v1_facilities_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/facilities/{facility_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Facility */
        patch: operations["edit_facility_api_v1_facilities__facility_id__patch"];
        trace?: never;
    };
    "/api/v1/hazard-rules": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Hazard Rules */
        get: operations["list_hazard_rules_api_v1_hazard_rules_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Incidents */
        get: operations["list_incidents_api_v1_incidents_get"];
        put?: never;
        /** Declare */
        post: operations["declare_api_v1_incidents_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read */
        get: operations["read_api_v1_incidents__incident_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit */
        patch: operations["edit_api_v1_incidents__incident_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/agencies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Invite */
        post: operations["invite_api_v1_incidents__incident_id__agencies_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/agencies/{agency_id}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Withdraw */
        post: operations["withdraw_api_v1_incidents__incident_id__agencies__agency_id__withdraw_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/alerts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Alerts */
        get: operations["list_alerts_api_v1_incidents__incident_id__alerts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/alerts/{alert_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Alert */
        get: operations["get_alert_api_v1_incidents__incident_id__alerts__alert_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/alerts/{alert_id}/acknowledge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Acknowledge Alert */
        post: operations["acknowledge_alert_api_v1_incidents__incident_id__alerts__alert_id__acknowledge_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/alerts/{alert_id}/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resolve Alert */
        post: operations["resolve_alert_api_v1_incidents__incident_id__alerts__alert_id__resolve_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/assignment-candidates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Assignment Candidates */
        get: operations["list_assignment_candidates_api_v1_incidents__incident_id__assignment_candidates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/assignments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Incident Assignments */
        get: operations["list_incident_assignments_api_v1_incidents__incident_id__assignments_get"];
        put?: never;
        /** Assign To Incident */
        post: operations["assign_to_incident_api_v1_incidents__incident_id__assignments_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/assignments/{assignment_id}/revoke": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revoke Incident Assignment */
        post: operations["revoke_incident_assignment_api_v1_incidents__incident_id__assignments__assignment_id__revoke_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Buildings */
        get: operations["list_buildings_api_v1_incidents__incident_id__buildings_get"];
        put?: never;
        /** Create Building */
        post: operations["create_building_api_v1_incidents__incident_id__buildings_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Import Buildings */
        post: operations["import_buildings_api_v1_incidents__incident_id__buildings_import_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings/{building_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Building */
        get: operations["get_building_api_v1_incidents__incident_id__buildings__building_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Building */
        patch: operations["edit_building_api_v1_incidents__incident_id__buildings__building_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Assessments */
        get: operations["list_assessments_api_v1_incidents__incident_id__buildings__building_id__assessments_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/propose": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Propose Grade */
        post: operations["propose_grade_api_v1_incidents__incident_id__buildings__building_id__assessments_propose_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Review Assessment */
        post: operations["review_assessment_api_v1_incidents__incident_id__buildings__building_id__assessments__assessment_id__review_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings/{building_id}/cost-estimates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Estimates */
        get: operations["list_estimates_api_v1_incidents__incident_id__buildings__building_id__cost_estimates_get"];
        put?: never;
        /** Compute Estimate */
        post: operations["compute_estimate_api_v1_incidents__incident_id__buildings__building_id__cost_estimates_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/buildings/{building_id}/imagery": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Building Imagery */
        get: operations["building_imagery_api_v1_incidents__incident_id__buildings__building_id__imagery_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/capture-sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Captures */
        get: operations["list_captures_api_v1_incidents__incident_id__capture_sessions_get"];
        put?: never;
        /** Create Capture */
        post: operations["create_capture_api_v1_incidents__incident_id__capture_sessions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Capture Detail */
        get: operations["capture_detail_api_v1_incidents__incident_id__capture_sessions__session_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/images": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Images */
        get: operations["list_images_api_v1_incidents__incident_id__capture_sessions__session_id__images_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/rasters/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Register Raster */
        post: operations["register_raster_api_v1_incidents__incident_id__capture_sessions__session_id__rasters_register_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Capture Upload */
        post: operations["create_capture_upload_api_v1_incidents__incident_id__capture_sessions__session_id__upload_intents_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Capture Upload */
        get: operations["get_capture_upload_api_v1_incidents__incident_id__capture_sessions__session_id__upload_intents__intent_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete Capture Upload */
        post: operations["complete_capture_upload_api_v1_incidents__incident_id__capture_sessions__session_id__upload_intents__intent_id__complete_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Cases */
        get: operations["list_cases_api_v1_incidents__incident_id__cases_get"];
        put?: never;
        /** Report Case */
        post: operations["report_case_api_v1_incidents__incident_id__cases_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/cases/{case_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Case */
        get: operations["get_case_api_v1_incidents__incident_id__cases__case_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Case */
        patch: operations["edit_case_api_v1_incidents__incident_id__cases__case_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/cases/{case_id}/assign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Assign Case */
        post: operations["assign_case_api_v1_incidents__incident_id__cases__case_id__assign_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/cases/{case_id}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Case History */
        get: operations["case_history_api_v1_incidents__incident_id__cases__case_id__events_get"];
        put?: never;
        /** Record Event */
        post: operations["record_event_api_v1_incidents__incident_id__cases__case_id__events_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/cases/{case_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Progress Case */
        post: operations["progress_case_api_v1_incidents__incident_id__cases__case_id__status_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/cases/{case_id}/triage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Triage Case */
        post: operations["triage_case_api_v1_incidents__incident_id__cases__case_id__triage_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/cases/{case_id}/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify Case */
        post: operations["verify_case_api_v1_incidents__incident_id__cases__case_id__verify_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/citizen-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Intake Requests */
        get: operations["intake_requests_api_v1_incidents__incident_id__citizen_requests_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Inspect Request */
        get: operations["inspect_request_api_v1_incidents__incident_id__citizen_requests__request_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/duplicate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Duplicate Request */
        post: operations["duplicate_request_api_v1_incidents__incident_id__citizen_requests__request_id__duplicate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reject Request */
        post: operations["reject_request_api_v1_incidents__incident_id__citizen_requests__request_id__reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify Request */
        post: operations["verify_request_api_v1_incidents__incident_id__citizen_requests__request_id__verify_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/damage-summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Damage Summary */
        get: operations["damage_summary_api_v1_incidents__incident_id__damage_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/detections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Detections */
        get: operations["list_detections_api_v1_incidents__incident_id__detections_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/detections/{detection_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Detection */
        get: operations["get_detection_api_v1_incidents__incident_id__detections__detection_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/detections/{detection_id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Review Detection */
        post: operations["review_detection_api_v1_incidents__incident_id__detections__detection_id__review_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Incident Events */
        get: operations["incident_events_api_v1_incidents__incident_id__events_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/exports/geojson": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Export Geojson */
        get: operations["export_geojson_api_v1_incidents__incident_id__exports_geojson_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/hazards": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Hazards */
        get: operations["list_hazards_api_v1_incidents__incident_id__hazards_get"];
        put?: never;
        /** Report Hazard */
        post: operations["report_hazard_api_v1_incidents__incident_id__hazards_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/hazards/{hazard_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Hazard Detail */
        get: operations["hazard_detail_api_v1_incidents__incident_id__hazards__hazard_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/hazards/{hazard_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Change Hazard */
        post: operations["change_hazard_api_v1_incidents__incident_id__hazards__hazard_id__status_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/images/{image_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Image Detail */
        get: operations["image_detail_api_v1_incidents__incident_id__images__image_id__get"];
        put?: never;
        post?: never;
        /** Exclude Image */
        delete: operations["exclude_image_api_v1_incidents__incident_id__images__image_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/images/{image_id}/location": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Correct Location */
        patch: operations["correct_location_api_v1_incidents__incident_id__images__image_id__location_patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/import-upload-intents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Imports Upload */
        post: operations["create_imports_upload_api_v1_incidents__incident_id__import_upload_intents_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Imports Upload */
        get: operations["get_imports_upload_api_v1_incidents__incident_id__import_upload_intents__intent_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete Imports Upload */
        post: operations["complete_imports_upload_api_v1_incidents__incident_id__import_upload_intents__intent_id__complete_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/infrastructure-assets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Assets */
        get: operations["list_assets_api_v1_incidents__incident_id__infrastructure_assets_get"];
        put?: never;
        /** Create Asset */
        post: operations["create_asset_api_v1_incidents__incident_id__infrastructure_assets_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Asset */
        patch: operations["edit_asset_api_v1_incidents__incident_id__infrastructure_assets__asset_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Set Power */
        post: operations["set_power_api_v1_incidents__incident_id__infrastructure_assets__asset_id__power_state_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Ingest Batches */
        get: operations["list_ingest_batches_api_v1_incidents__incident_id__ingest_batches_get"];
        put?: never;
        /** Create Ingest Batch */
        post: operations["create_ingest_batch_api_v1_incidents__incident_id__ingest_batches_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ingest Batch */
        get: operations["get_ingest_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Ingest Batch */
        patch: operations["update_ingest_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/analyze": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Analyze Batch */
        post: operations["analyze_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__analyze_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/artifacts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Batch Artifacts */
        get: operations["list_batch_artifacts_api_v1_incidents__incident_id__ingest_batches__batch_id__artifacts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancel Batch */
        post: operations["cancel_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__cancel_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Batch Files */
        get: operations["list_batch_files_api_v1_incidents__incident_id__ingest_batches__batch_id__files_get"];
        put?: never;
        /** Add Batch Files */
        post: operations["add_batch_files_api_v1_incidents__incident_id__ingest_batches__batch_id__files_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Correct Batch File */
        patch: operations["correct_batch_file_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete Batch File */
        post: operations["complete_batch_file_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__complete_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Download Batch File */
        get: operations["download_batch_file_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__download_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List File Parts */
        get: operations["list_file_parts_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__parts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sign File Parts */
        post: operations["sign_file_parts_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__sign_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/preflight": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preflight Batch */
        post: operations["preflight_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__preflight_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Batch Proposals */
        get: operations["list_batch_proposals_api_v1_incidents__incident_id__ingest_batches__batch_id__proposals_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Review Batch Proposal */
        post: operations["review_batch_proposal_api_v1_incidents__incident_id__ingest_batches__batch_id__proposals__proposal_id__review_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resume Batch */
        post: operations["resume_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__resume_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Batch Steps */
        get: operations["list_batch_steps_api_v1_incidents__incident_id__ingest_batches__batch_id__steps_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Retry Batch Step */
        post: operations["retry_batch_step_api_v1_incidents__incident_id__ingest_batches__batch_id__steps__step_id__retry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/invitations/respond": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Answer */
        post: operations["answer_api_v1_incidents__incident_id__invitations_respond_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/jobs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Jobs */
        get: operations["list_jobs_api_v1_incidents__incident_id__jobs_get"];
        put?: never;
        /** Queue Job */
        post: operations["queue_job_api_v1_incidents__incident_id__jobs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/jobs/{job_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Job */
        get: operations["get_job_api_v1_incidents__incident_id__jobs__job_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/jobs/{job_id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Retry Job */
        post: operations["retry_job_api_v1_incidents__incident_id__jobs__job_id__retry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/layers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Map Layers */
        get: operations["map_layers_api_v1_incidents__incident_id__layers_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/map": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Map Board */
        get: operations["map_board_api_v1_incidents__incident_id__map_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/missions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Missions */
        get: operations["list_missions_api_v1_incidents__incident_id__missions_get"];
        put?: never;
        /** Create Mission */
        post: operations["create_mission_api_v1_incidents__incident_id__missions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/missions/{mission_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Mission */
        get: operations["get_mission_api_v1_incidents__incident_id__missions__mission_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Mission */
        patch: operations["edit_mission_api_v1_incidents__incident_id__missions__mission_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Assign */
        post: operations["assign_api_v1_incidents__incident_id__missions__mission_id__assignments_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Release */
        post: operations["release_api_v1_incidents__incident_id__missions__mission_id__assignments__assignment_id__release_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Answer */
        post: operations["answer_api_v1_incidents__incident_id__missions__mission_id__assignments__assignment_id__respond_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/missions/{mission_id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History */
        get: operations["history_api_v1_incidents__incident_id__missions__mission_id__history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/missions/{mission_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Change Status */
        post: operations["change_status_api_v1_incidents__incident_id__missions__mission_id__status_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/positions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Submit Positions */
        post: operations["submit_positions_api_v1_incidents__incident_id__positions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/positions/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Position History */
        get: operations["position_history_api_v1_incidents__incident_id__positions_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/positions/latest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Latest Positions */
        get: operations["latest_positions_api_v1_incidents__incident_id__positions_latest_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/rasters": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Rasters */
        get: operations["list_rasters_api_v1_incidents__incident_id__rasters_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Reports */
        get: operations["list_reports_api_v1_incidents__incident_id__reports_get"];
        put?: never;
        /** Generate Report */
        post: operations["generate_report_api_v1_incidents__incident_id__reports_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Report */
        get: operations["get_report_api_v1_incidents__incident_id__reports__report_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Report */
        patch: operations["edit_report_api_v1_incidents__incident_id__reports__report_id__patch"];
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve Report */
        post: operations["approve_report_api_v1_incidents__incident_id__reports__report_id__approve_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}/export-pdf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Export Report */
        post: operations["export_report_api_v1_incidents__incident_id__reports__report_id__export_pdf_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}/pdf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Download Report */
        get: operations["download_report_api_v1_incidents__incident_id__reports__report_id__pdf_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Publish Report */
        post: operations["publish_report_api_v1_incidents__incident_id__reports__report_id__publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}/return": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Return Report */
        post: operations["return_report_api_v1_incidents__incident_id__reports__report_id__return_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}/shares": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Share Report */
        post: operations["share_report_api_v1_incidents__incident_id__reports__report_id__shares_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/reports/{report_id}/submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Submit Report */
        post: operations["submit_report_api_v1_incidents__incident_id__reports__report_id__submit_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/roads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Roads */
        get: operations["list_roads_api_v1_incidents__incident_id__roads_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/roads/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Import Roads */
        post: operations["import_roads_api_v1_incidents__incident_id__roads_import_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/roads/{segment_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Road Detail */
        get: operations["road_detail_api_v1_incidents__incident_id__roads__segment_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/roads/{segment_id}/observations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Road History */
        get: operations["road_history_api_v1_incidents__incident_id__roads__segment_id__observations_get"];
        put?: never;
        /** Report Road */
        post: operations["report_road_api_v1_incidents__incident_id__roads__segment_id__observations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/routes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Routes */
        get: operations["list_routes_api_v1_incidents__incident_id__routes_get"];
        put?: never;
        /** Save Route */
        post: operations["save_route_api_v1_incidents__incident_id__routes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/routes/plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Plan Route */
        post: operations["plan_route_api_v1_incidents__incident_id__routes_plan_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/routes/{route_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Route */
        get: operations["get_route_api_v1_incidents__incident_id__routes__route_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/similar-incidents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Similar Incidents */
        post: operations["similar_incidents_api_v1_incidents__incident_id__similar_incidents_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/sos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Sos */
        get: operations["list_sos_api_v1_incidents__incident_id__sos_get"];
        put?: never;
        /** Raise Sos */
        post: operations["raise_sos_api_v1_incidents__incident_id__sos_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/sos/{sos_id}/acknowledge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Acknowledge Sos */
        post: operations["acknowledge_sos_api_v1_incidents__incident_id__sos__sos_id__acknowledge_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/sos/{sos_id}/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resolve Sos */
        post: operations["resolve_sos_api_v1_incidents__incident_id__sos__sos_id__resolve_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Transition */
        post: operations["transition_api_v1_incidents__incident_id__status_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/tracks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Tracks */
        get: operations["list_tracks_api_v1_incidents__incident_id__tracks_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/tracks/{track_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Track */
        get: operations["get_track_api_v1_incidents__incident_id__tracks__track_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/tracks/{track_id}/convert-to-case": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Convert Track */
        post: operations["convert_track_api_v1_incidents__incident_id__tracks__track_id__convert_to_case_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/zones": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Zones */
        get: operations["list_zones_api_v1_incidents__incident_id__zones_get"];
        put?: never;
        /** Create Zone */
        post: operations["create_zone_api_v1_incidents__incident_id__zones_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/incidents/{incident_id}/zones/{zone_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete Zone */
        delete: operations["delete_zone_api_v1_incidents__incident_id__zones__zone_id__delete"];
        options?: never;
        head?: never;
        /** Edit Zone */
        patch: operations["edit_zone_api_v1_incidents__incident_id__zones__zone_id__patch"];
        trace?: never;
    };
    "/api/v1/integrations/utility/power-states": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Apply Power States */
        post: operations["apply_power_states_api_v1_integrations_utility_power_states_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Me */
        get: operations["me_api_v1_me_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Me */
        patch: operations["update_me_api_v1_me_patch"];
        trace?: never;
    };
    "/api/v1/me/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** My Cases */
        get: operations["my_cases_api_v1_me_cases_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/devices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Register Device */
        post: operations["register_device_api_v1_me_devices_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/devices/{device_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove Device */
        delete: operations["remove_device_api_v1_me_devices__device_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/invitations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List My Invitations */
        get: operations["list_my_invitations_api_v1_me_invitations_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/invitations/{invitation_id}/response": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Answer Invitation */
        post: operations["answer_invitation_api_v1_me_invitations__invitation_id__response_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/mfa/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm Mfa */
        post: operations["confirm_mfa_api_v1_me_mfa_confirm_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/mfa/enroll": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Enroll Mfa */
        post: operations["enroll_mfa_api_v1_me_mfa_enroll_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/missions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** My Missions */
        get: operations["my_missions_api_v1_me_missions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/missions/{mission_id}/route": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Assigned Route */
        get: operations["assigned_route_api_v1_me_missions__mission_id__route_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Notifications */
        get: operations["list_notifications_api_v1_me_notifications_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/notifications/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mark Notifications Read */
        post: operations["mark_notifications_read_api_v1_me_notifications_read_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/media/upload-intents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Media Upload */
        post: operations["create_media_upload_api_v1_media_upload_intents_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/media/upload-intents/{intent_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Media Upload */
        get: operations["get_media_upload_api_v1_media_upload_intents__intent_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/media/upload-intents/{intent_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete Media Upload */
        post: operations["complete_media_upload_api_v1_media_upload_intents__intent_id__complete_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/media/{media_id}/download-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Download Media */
        get: operations["download_media_api_v1_media__media_id__download_url_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/shared": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Shared Reports */
        get: operations["shared_reports_api_v1_reports_shared_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Roles */
        get: operations["list_roles_api_v1_roles_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teams": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Teams */
        get: operations["list_teams_api_v1_teams_get"];
        put?: never;
        /** Create Team */
        post: operations["create_team_api_v1_teams_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teams/{team_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Team */
        patch: operations["edit_team_api_v1_teams__team_id__patch"];
        trace?: never;
    };
    "/api/v1/teams/{team_id}/members": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Members */
        get: operations["list_members_api_v1_teams__team_id__members_get"];
        put?: never;
        /** Add Member */
        post: operations["add_member_api_v1_teams__team_id__members_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teams/{team_id}/members/{user_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change Leader */
        patch: operations["change_leader_api_v1_teams__team_id__members__user_id__patch"];
        trace?: never;
    };
    "/api/v1/teams/{team_id}/members/{user_id}/remove": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Remove Member */
        post: operations["remove_member_api_v1_teams__team_id__members__user_id__remove_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Users */
        get: operations["list_users_api_v1_users_get"];
        put?: never;
        /** Invite User */
        post: operations["invite_user_api_v1_users_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/users/{user_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get User */
        get: operations["get_user_api_v1_users__user_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update User */
        patch: operations["update_user_api_v1_users__user_id__patch"];
        trace?: never;
    };
    "/api/v1/users/{user_id}/invitation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resend Invitation */
        post: operations["resend_invitation_api_v1_users__user_id__invitation_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/users/{user_id}/reactivate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reactivate User */
        post: operations["reactivate_user_api_v1_users__user_id__reactivate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/users/{user_id}/suspend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Suspend User */
        post: operations["suspend_user_api_v1_users__user_id__suspend_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/vehicles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Vehicles */
        get: operations["list_vehicles_api_v1_vehicles_get"];
        put?: never;
        /** Register Vehicle */
        post: operations["register_vehicle_api_v1_vehicles_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/vehicles/{vehicle_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Vehicle */
        patch: operations["edit_vehicle_api_v1_vehicles__vehicle_id__patch"];
        trace?: never;
    };
    "/api/v1/view-presets/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Current Preset */
        get: operations["current_preset_api_v1_view_presets_current_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AcceptInvitationIn */
        AcceptInvitationIn: {
            /** Password */
            password: string;
            /** Token */
            token: string;
        };
        /** AccessReceipt */
        AccessReceipt: {
            /** Expires At */
            expires_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * State
             * @enum {string}
             */
            state: "PENDING" | "ACTIVE" | "DECLINED" | "REVOKED" | "EXPIRED";
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
            /** Version */
            version: number;
        };
        /** AccountInvitation */
        AccountInvitation: {
            /** Expires At */
            expires_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Invited At
             * Format: date-time
             */
            invited_at: string;
            /**
             * Kind
             * @description STAFF: access offered to you. AGENCY: your agency is asked to join.
             * @enum {string}
             */
            kind: "STAFF" | "AGENCY";
            /** Version */
            version: number;
        };
        /** ActiveAlert */
        ActiveAlert: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Incident Name */
            incident_name: string;
            /** Rule Code */
            rule_code: string;
            /** Severity */
            severity: number;
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED" | "FALSE_ALARM";
            /** Title */
            title: string;
            /**
             * Triggered At
             * Format: date-time
             */
            triggered_at: string;
        };
        /** AddMember */
        AddMember: {
            /**
             * Is Leader
             * @default false
             */
            is_leader: boolean;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** AgencyCreateIn */
        AgencyCreateIn: {
            /**
             * Agency Type
             * @enum {string}
             */
            agency_type: "GOVERNMENT" | "POLICE" | "EMS" | "FIRE";
            jurisdiction?: components["schemas"]["MultiPolygonIn"] | null;
            /** Name */
            name: string;
            /** Parent Agency Id */
            parent_agency_id?: string | null;
            /** Phone */
            phone?: string | null;
        };
        /** AgencySummaryOut */
        AgencySummaryOut: {
            /**
             * Agency Type
             * @enum {string}
             */
            agency_type: "GOVERNMENT" | "POLICE" | "EMS" | "FIRE";
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Active */
            is_active: boolean;
            /** Name */
            name: string;
            /** Parent Agency Id */
            parent_agency_id: string | null;
            /** Phone */
            phone: string | null;
        };
        /**
         * AgencyUpdateIn
         * @description Send only what changes; null clears the parent, jurisdiction or phone.
         *     ``agency_type`` and ``is_active`` need ``agency.manage`` (OD-36).
         */
        AgencyUpdateIn: {
            /** Agency Type */
            agency_type?: ("GOVERNMENT" | "POLICE" | "EMS" | "FIRE") | null;
            /** Is Active */
            is_active?: boolean | null;
            jurisdiction?: components["schemas"]["MultiPolygonIn"] | null;
            /** Name */
            name?: string | null;
            /** Parent Agency Id */
            parent_agency_id?: string | null;
            /** Phone */
            phone?: string | null;
        };
        /** AlertDetail */
        AlertDetail: {
            /** Acknowledged At */
            acknowledged_at: string | null;
            /** Assets */
            assets: components["schemas"]["Partner"][];
            /** Closed Segments */
            closed_segments: number[];
            danger_zone: components["schemas"]["rescuevision_api__hazards__schemas__Zone"];
            /** Distance M */
            distance_m: number | null;
            /** Hazard Ids */
            hazard_ids: string[];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Resolution Note */
            resolution_note: string | null;
            /** Resolved At */
            resolved_at: string | null;
            /** Rule Code */
            rule_code: string;
            /** Severity */
            severity: number;
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED" | "FALSE_ALARM";
            /** Title */
            title: string;
            /**
             * Triggered At
             * Format: date-time
             */
            triggered_at: string;
        };
        /** AnalysisAccepted */
        AnalysisAccepted: {
            /**
             * Job Id
             * Format: uuid
             */
            job_id: string;
            /** Status Url */
            status_url: string;
        };
        /** Analyze */
        Analyze: {
            /** Building Id */
            building_id?: string | null;
            /**
             * Job Type
             * @enum {string}
             */
            job_type: "ANALYZE" | "EMBED" | "STITCH";
            /** Pre Session Id */
            pre_session_id?: string | null;
            /**
             * Session Id
             * Format: uuid
             */
            session_id: string;
            /** Tasks */
            tasks: ("BUILDING_SEGMENTATION" | "DAMAGE_CLASSIFICATION" | "CHANGE_DETECTION" | "PERSON_DETECTION" | "PERSON_TRACKING" | "ROAD_CONDITION" | "HAZARD_SEGMENTATION" | "FIRE_SMOKE_DETECTION" | "IMAGE_EMBEDDING")[];
        };
        /** AnalyzeAccepted */
        AnalyzeAccepted: {
            /**
             * Batch Id
             * Format: uuid
             */
            batch_id: string;
            /** Revision */
            revision: number;
            /** Status Url */
            status_url: string;
        };
        /** AnalyzeRequest */
        AnalyzeRequest: {
            /** Plan Digest */
            plan_digest: string;
            /** Revision */
            revision: number;
        };
        /** Answer */
        Answer: {
            /** Accept */
            accept: boolean;
        };
        /** Approval */
        Approval: {
            /** Review Note */
            review_note?: string | null;
        };
        /** AsHazard */
        AsHazard: {
            /**
             * Hazard Type
             * @enum {string}
             */
            hazard_type: "FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL";
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            outcome: "HAZARD";
            /** Severity */
            severity: number;
            /** Water Depth Cm */
            water_depth_cm?: number | null;
        };
        /** AsRoadObservation */
        AsRoadObservation: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            outcome: "ROAD_OBSERVATION";
            /**
             * Road Condition
             * @enum {string}
             */
            road_condition: "CLEAR" | "DAMAGED" | "DEBRIS" | "FLOODED" | "BLOCKED" | "UNKNOWN";
            /** Segment Id */
            segment_id: number;
            /** Water Depth Cm */
            water_depth_cm?: number | null;
        };
        /** Assessment */
        Assessment: {
            /** Assessed By */
            assessed_by: string | null;
            /**
             * Building Id
             * Format: uuid
             */
            building_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Damage Grade
             * @enum {string}
             */
            damage_grade: "NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Inference Run Id */
            inference_run_id: string | null;
            /** Is Current */
            is_current: boolean;
            /** Method */
            method: string;
            /** Review Note */
            review_note: string | null;
            /** Review Status */
            review_status: ("CONFIRMED" | "CORRECTED" | "REJECTED") | "PENDING";
            /** Reviewed At */
            reviewed_at: string | null;
            /** Reviewed By */
            reviewed_by: string | null;
        };
        /** AssessmentReview */
        AssessmentReview: {
            /** Cost Profile Id */
            cost_profile_id?: string | null;
            /** Damage Grade */
            damage_grade?: ("NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED") | null;
            /**
             * Decision
             * @enum {string}
             */
            decision: "CONFIRMED" | "CORRECTED" | "REJECTED";
            /** Reason */
            reason?: string | null;
        };
        /** Asset */
        Asset: {
            /**
             * Asset Type
             * @enum {string}
             */
            asset_type: "POWER_LINE" | "TRANSFORMER" | "SUBSTATION" | "GAS_PIPELINE" | "FUEL_STATION";
            /** Geom */
            geom: components["schemas"]["rescuevision_api__hazards__schemas__Point"] | components["schemas"]["Line"] | components["schemas"]["Polygon"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Operator */
            operator: string | null;
            /**
             * Power State
             * @enum {string}
             */
            power_state: "UNKNOWN" | "ENERGIZED" | "DE_ENERGIZED";
            /** State Updated At */
            state_updated_at: string | null;
            /** Voltage Kv */
            voltage_kv: number | null;
        };
        /** AssetCreate */
        AssetCreate: {
            /**
             * Asset Type
             * @enum {string}
             */
            asset_type: "POWER_LINE" | "TRANSFORMER" | "SUBSTATION" | "GAS_PIPELINE" | "FUEL_STATION";
            /** Geom */
            geom: components["schemas"]["rescuevision_api__hazards__schemas__Point"] | components["schemas"]["Line"] | components["schemas"]["Polygon"];
            /** Operator */
            operator?: string | null;
            /**
             * Power State
             * @default UNKNOWN
             * @enum {string}
             */
            power_state: "UNKNOWN" | "ENERGIZED" | "DE_ENERGIZED";
            /** Voltage Kv */
            voltage_kv?: number | null;
        };
        /** Assign */
        Assign: {
            /**
             * Grant Access
             * @description Also give the people who need it access to this incident. Without it, missing access is refused with assignee_access_missing.
             * @default false
             */
            grant_access: boolean;
            /** Team Id */
            team_id?: string | null;
            /** User Id */
            user_id?: string | null;
            /** Vehicle Id */
            vehicle_id?: string | null;
        };
        /** AssignIncident */
        AssignIncident: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            action: "ASSIGN_INCIDENT";
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
        };
        /** Assignment */
        Assignment: {
            /**
             * Assigned At
             * Format: date-time
             */
            assigned_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Mission Id
             * Format: uuid
             */
            mission_id: string;
            /** Released At */
            released_at: string | null;
            /** Responded At */
            responded_at: string | null;
            /**
             * Response
             * @enum {string}
             */
            response: "PENDING" | "ACCEPTED" | "DECLINED";
            /** Team Id */
            team_id: string | null;
            /** User Id */
            user_id: string | null;
            /** Vehicle Id */
            vehicle_id: string | null;
        };
        /** AssignmentCandidate */
        AssignmentCandidate: {
            /**
             * Access
             * @enum {string}
             */
            access: "NONE" | "PENDING" | "ACTIVE";
            /**
             * Assignment Id
             * @description The open offer or access, if any.
             */
            assignment_id: string | null;
            /** Full Name */
            full_name: string;
            /**
             * Role Code
             * @enum {string}
             */
            role_code: "ANALYST" | "FIELD_RESPONDER";
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** Attributes */
        Attributes: {
            /** Water Depth Cm */
            water_depth_cm?: number | null;
        };
        /** AuditEntryOut */
        AuditEntryOut: {
            /** Action */
            action: string;
            /** Actor User Id */
            actor_user_id: string | null;
            /** After */
            after: {
                [key: string]: unknown;
            } | null;
            /** Before */
            before: {
                [key: string]: unknown;
            } | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Entity Id */
            entity_id: string | null;
            /** Entity Table */
            entity_table: string;
            /** Id */
            id: number;
        };
        /**
         * BBox
         * @description A map viewport: ordered corners, not empty, at most ``MAX_BBOX_AREA_KM2``,
         *     and no side longer than ``MAX_BBOX_SIDE_KM`` or ``MAX_BBOX_SIDE_DEGREES``.
         *     A box never crosses the antimeridian (``min_lon < max_lon``).
         */
        BBox: {
            /** Max Lat */
            max_lat: number;
            /** Max Lon */
            max_lon: number;
            /** Min Lat */
            min_lat: number;
            /** Min Lon */
            min_lon: number;
        };
        /** Batch */
        Batch: {
            /** Positions */
            positions: components["schemas"]["Fix"][];
        };
        /** BatchActionReceipt */
        BatchActionReceipt: {
            /**
             * Batch Id
             * Format: uuid
             */
            batch_id: string;
            /**
             * State
             * @enum {string}
             */
            state: "DRAFT" | "UPLOADING" | "PREFLIGHT" | "READY" | "RUNNING" | "WAITING" | "COMPLETED" | "FAILED" | "CANCELLED";
            /** Status Url */
            status_url: string;
        };
        /** BatchArtifact */
        BatchArtifact: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Download Url */
            download_url: string | null;
            /** Expires At */
            expires_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "ORTHOMOSAIC" | "MESH_3D_TILES" | "PREVIEW" | "DETECTIONS" | "BUILDINGS";
            /** Layer Revision */
            layer_revision: number;
            /** Sha256 */
            sha256: string;
            /** Size Bytes */
            size_bytes: number;
            /**
             * Step Id
             * Format: uuid
             */
            step_id: string;
        };
        /** BatchCancelRequest */
        BatchCancelRequest: {
            /** Generation */
            generation: number;
        };
        /** BatchCounts */
        BatchCounts: {
            /** By Media Kind */
            by_media_kind: {
                [key: string]: number;
            };
            /** By Skip Reason */
            by_skip_reason: {
                [key: string]: number;
            };
            /** By Stage */
            by_stage: {
                [key: string]: number;
            };
            /** By State */
            by_state: {
                [key: string]: number;
            };
            /** Declared Bytes */
            declared_bytes: number;
            /** Skipped Files */
            skipped_files: number;
            /** Total Files */
            total_files: number;
            /** Uploaded Bytes */
            uploaded_bytes: number;
            /** Uploaded Files */
            uploaded_files: number;
            /** Verified Files */
            verified_files: number;
        };
        /** BatchCreate */
        BatchCreate: {
            /** Name */
            name: string;
        };
        /** BatchEdit */
        BatchEdit: {
            /** Name */
            name: string;
            /** Revision */
            revision: number;
        };
        /** BatchFile */
        BatchFile: {
            /** Client Id */
            client_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Media Kind
             * @enum {string}
             */
            media_kind: "PHOTO" | "VIDEO" | "GEOTIFF" | "ARCHIVE" | "TILE_ARCHIVE" | "UNKNOWN";
            /** Mime Type */
            mime_type: string | null;
            /** Product Target */
            product_target: ("ORTHOMOSAIC" | "MESH_3D_TILES") | null;
            /** Relative Path */
            relative_path: string;
            /** Sha256 */
            sha256: string;
            /** Size Bytes */
            size_bytes: number;
            /** Skip Reason */
            skip_reason: ("duplicate_file" | "unsupported_type" | "corrupt_media" | "missing_gps" | "outside_incident_area" | "size_limit_exceeded" | "pixel_limit_exceeded" | "archive_invalid" | "excluded_by_user") | null;
            /**
             * State
             * @enum {string}
             */
            state: "DECLARED" | "UPLOADING" | "UPLOADED" | "VERIFIED" | "SKIPPED" | "REJECTED";
            /** Upload Generation */
            upload_generation: number;
        };
        /** BatchFileCorrected */
        BatchFileCorrected: {
            /**
             * Batch Revision
             * @description New batch revision after this correction; pass to the next edit.
             */
            batch_revision: number;
            /** Client Id */
            client_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Media Kind
             * @enum {string}
             */
            media_kind: "PHOTO" | "VIDEO" | "GEOTIFF" | "ARCHIVE" | "TILE_ARCHIVE" | "UNKNOWN";
            /** Mime Type */
            mime_type: string | null;
            /** Product Target */
            product_target: ("ORTHOMOSAIC" | "MESH_3D_TILES") | null;
            /** Relative Path */
            relative_path: string;
            /** Sha256 */
            sha256: string;
            /** Size Bytes */
            size_bytes: number;
            /** Skip Reason */
            skip_reason: ("duplicate_file" | "unsupported_type" | "corrupt_media" | "missing_gps" | "outside_incident_area" | "size_limit_exceeded" | "pixel_limit_exceeded" | "archive_invalid" | "excluded_by_user") | null;
            /**
             * State
             * @enum {string}
             */
            state: "DECLARED" | "UPLOADING" | "UPLOADED" | "VERIFIED" | "SKIPPED" | "REJECTED";
            /** Upload Generation */
            upload_generation: number;
        };
        /** BatchFileCorrection */
        BatchFileCorrection: {
            /** Altitude M */
            altitude_m?: number | null;
            /** Exclude */
            exclude?: boolean | null;
            /** Lat */
            lat?: number | null;
            /** Lon */
            lon?: number | null;
            /** Reason */
            reason: string;
            /** Revision */
            revision: number;
        };
        /** BatchFileInput */
        BatchFileInput: {
            /** Client Id */
            client_id: string;
            /** Mime Type */
            mime_type?: string | null;
            /** Product Target */
            product_target?: ("ORTHOMOSAIC" | "MESH_3D_TILES") | null;
            /** Relative Path */
            relative_path: string;
            /** Sha256 */
            sha256: string;
            /** Size Bytes */
            size_bytes: number;
        };
        /** BatchFilesAdd */
        BatchFilesAdd: {
            /** Entries */
            entries: components["schemas"]["BatchFileInput"][];
            /** Revision */
            revision: number;
        };
        /** BatchFilesReceipt */
        BatchFilesReceipt: {
            /**
             * Batch Id
             * Format: uuid
             */
            batch_id: string;
            /** Items */
            items: components["schemas"]["BatchFile"][];
            /** Revision */
            revision: number;
        };
        /** BatchGroup */
        BatchGroup: {
            /** Camera Model */
            camera_model?: string | null;
            /** File Ids */
            file_ids: string[];
            /** Group Key */
            group_key: string;
            /**
             * Media Kind
             * @enum {string}
             */
            media_kind: "PHOTO" | "VIDEO" | "GEOTIFF" | "ARCHIVE" | "TILE_ARCHIVE" | "UNKNOWN";
            /** Needs Review Reasons */
            needs_review_reasons: string[];
        };
        /** BatchProposal */
        BatchProposal: {
            /** Confidence */
            confidence: number | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Frame Index */
            frame_index: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Kind */
            kind: string;
            location: components["schemas"]["ProposalLocation"] | null;
            /** Model Name */
            model_name: string | null;
            /** Model Version */
            model_version: string | null;
            /**
             * Review State
             * @enum {string}
             */
            review_state: "PENDING" | "CONFIRMED" | "CORRECTED" | "REJECTED";
            /** Source File Id */
            source_file_id: string | null;
            /** Version */
            version: number;
        };
        /** BatchResumeRequest */
        BatchResumeRequest: {
            /** Revision */
            revision: number;
        };
        /** BatchStep */
        BatchStep: {
            /** Attempt */
            attempt: number;
            /** Blocker Codes */
            blocker_codes: ("model_unapproved" | "capability_disabled" | "missing_orthomosaic" | "missing_mesh" | "missing_gps" | "upstream_failed")[];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Reason Code */
            reason_code: string | null;
            /**
             * Stage
             * @enum {string}
             */
            stage: "VERIFY" | "PREFLIGHT" | "ORTHOMOSAIC" | "MESH_3D_TILES" | "PERSON_DETECTION" | "BUILDING_DAMAGE" | "HAZARD_DETECTION";
            /**
             * State
             * @enum {string}
             */
            state: "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "WAITING_MODEL" | "WAITING_CAPABILITY" | "WAITING_INPUT";
            /** Units Done */
            units_done: number;
            /** Units Total */
            units_total: number;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** BatchSummary */
        BatchSummary: {
            /** Allowed Actions */
            allowed_actions: ("EDIT" | "ADD_FILES" | "PREFLIGHT" | "ANALYZE" | "RESUME" | "CANCEL" | "ADD_SUPPLEMENTAL")[];
            counts: components["schemas"]["BatchCounts"];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Expires At */
            expires_at: string | null;
            /** Generation */
            generation: number;
            /** Groups */
            groups?: components["schemas"]["BatchGroup"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /**
             * Max Concurrent Files
             * @default 4
             */
            max_concurrent_files: number;
            /**
             * Max Files Per Request
             * @default 100
             */
            max_files_per_request: number;
            /**
             * Max Page Size
             * @default 100
             */
            max_page_size: number;
            /** Name */
            name: string;
            /** Parent Id */
            parent_id: string | null;
            /**
             * Part Size
             * @default 8388608
             */
            part_size: number;
            /** Plan Digest */
            plan_digest: string | null;
            /** Revision */
            revision: number;
            /**
             * State
             * @enum {string}
             */
            state: "DRAFT" | "UPLOADING" | "PREFLIGHT" | "READY" | "RUNNING" | "WAITING" | "COMPLETED" | "FAILED" | "CANCELLED";
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** Board */
        Board: {
            /** Features */
            features: components["schemas"]["BoardFeature"][];
            /**
             * Type
             * @constant
             */
            type: "FeatureCollection";
        };
        /** BoardFeature */
        BoardFeature: {
            /** Geometry */
            geometry: {
                [key: string]: unknown;
            };
            /** Id */
            id: string;
            properties: components["schemas"]["BoardProperties"];
            /**
             * Type
             * @constant
             */
            type: "Feature";
        };
        /**
         * BoardProperties
         * @description What a map marker says. Category and status are codes the client translates.
         */
        BoardProperties: {
            /** Agency */
            agency?: string | null;
            /** Available */
            available?: number | null;
            /** Capacity */
            capacity?: number | null;
            /** Category */
            category: string;
            /** Depth Cm */
            depth_cm?: number | null;
            /** Height M */
            height_m?: number | null;
            /**
             * Layer
             * @enum {string}
             */
            layer: "area" | "building" | "road" | "hazard" | "asset" | "alert" | "zone" | "facility" | "case" | "mission" | "route" | "sos";
            /** Mission Id */
            mission_id?: string | null;
            /** Name */
            name?: string | null;
            /** People */
            people?: number | null;
            /** Severity */
            severity?: number | null;
            /** Status */
            status?: string | null;
            /** Use */
            use?: string | null;
        };
        /** Building */
        Building: {
            /** Address */
            address: string | null;
            /** Area M2 */
            area_m2: number;
            /** Assessment Id */
            assessment_id: string | null;
            /**
             * Construction
             * @enum {string}
             */
            construction: "REINFORCED_CONCRETE" | "MASONRY" | "STEEL" | "WOOD" | "UNKNOWN";
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Damage Grade */
            damage_grade: ("NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED") | null;
            /** Est Occupants */
            est_occupants: number | null;
            /** Floors */
            floors: number | null;
            footprint: components["schemas"]["Polygon"];
            /** Height M */
            height_m: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /**
             * Occupancy
             * @enum {string}
             */
            occupancy: "RESIDENTIAL" | "COMMERCIAL" | "HOSPITAL" | "SCHOOL" | "GOVERNMENT" | "INDUSTRIAL" | "RELIGIOUS" | "UNKNOWN";
            /** Review Status */
            review_status: ("CONFIRMED" | "CORRECTED" | "REJECTED") | "PENDING" | null;
            /** Source */
            source: string;
        };
        /** BuildingAccepted */
        BuildingAccepted: {
            /**
             * Job Id
             * Format: uuid
             */
            job_id: string;
            /** Status Url */
            status_url: string;
        };
        /** BuildingCreate */
        BuildingCreate: {
            /** Address */
            address?: string | null;
            /** Construction */
            construction?: ("REINFORCED_CONCRETE" | "MASONRY" | "STEEL" | "WOOD" | "UNKNOWN") | null;
            /** Est Occupants */
            est_occupants?: number | null;
            /** Floors */
            floors?: number | null;
            footprint: components["schemas"]["Polygon"];
            /** Height M */
            height_m?: number | null;
            /** Occupancy */
            occupancy?: ("RESIDENTIAL" | "COMMERCIAL" | "HOSPITAL" | "SCHOOL" | "GOVERNMENT" | "INDUSTRIAL" | "RELIGIOUS" | "UNKNOWN") | null;
        };
        /** BuildingEdit */
        BuildingEdit: {
            /** Address */
            address?: string | null;
            /** Construction */
            construction?: ("REINFORCED_CONCRETE" | "MASONRY" | "STEEL" | "WOOD" | "UNKNOWN") | null;
            /** Est Occupants */
            est_occupants?: number | null;
            /** Floors */
            floors?: number | null;
            /** Height M */
            height_m?: number | null;
            /** Occupancy */
            occupancy?: ("RESIDENTIAL" | "COMMERCIAL" | "HOSPITAL" | "SCHOOL" | "GOVERNMENT" | "INDUSTRIAL" | "RELIGIOUS" | "UNKNOWN") | null;
        };
        /** BuildingImage */
        BuildingImage: {
            /** Captured At */
            captured_at: string | null;
            /**
             * Image Id
             * Format: uuid
             */
            image_id: string;
            /**
             * Phase
             * @enum {string}
             */
            phase: "PRE_EVENT" | "POST_EVENT";
            /**
             * Session Id
             * Format: uuid
             */
            session_id: string;
        };
        /** BuildingImport */
        BuildingImport: {
            /**
             * Intent Id
             * Format: uuid
             */
            intent_id: string;
            /**
             * Source
             * @enum {string}
             */
            source: "OSM" | "OVERTURE";
        };
        /**
         * Capabilities
         * @description What the reader may do in this incident now.
         */
        Capabilities: {
            /** Analyze */
            analyze: boolean;
            /** Manage Roster */
            manage_roster: boolean;
            /**
             * Operations
             * @description Read its operational content, not only this header.
             */
            operations: boolean;
            /** Upload */
            upload: boolean;
        };
        /** Capture */
        Capture: {
            /** Client Sha256 */
            client_sha256?: string | null;
            /**
             * Declared Mime
             * @enum {string}
             */
            declared_mime: "image/jpeg" | "image/tiff" | "image/png";
            /** Frame Index */
            frame_index?: number | null;
            /**
             * Media Kind
             * @enum {string}
             */
            media_kind: "PHOTO" | "VIDEO_FRAME";
            /**
             * Multipart
             * @default false
             */
            multipart: boolean;
            /** Size Bytes */
            size_bytes: number;
            /**
             * Spectral Band
             * @enum {string}
             */
            spectral_band: "RGB" | "THERMAL";
        };
        /** CaptureImage */
        CaptureImage: {
            /** Altitude Agl M */
            altitude_agl_m: number | null;
            camera_position: components["schemas"]["Pose"] | null;
            /** Captured At */
            captured_at: string | null;
            /** Excluded */
            excluded: boolean;
            /** Excluded Reason */
            excluded_reason: string | null;
            /** Frame Index */
            frame_index: number | null;
            /** Gimbal Pitch */
            gimbal_pitch: number | null;
            /** Gimbal Roll */
            gimbal_roll: number | null;
            /** Gimbal Yaw */
            gimbal_yaw: number | null;
            /** Gps Accuracy M */
            gps_accuracy_m: number | null;
            /** Gsd Cm */
            gsd_cm: number | null;
            /** Height Px */
            height_px: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Media Kind
             * @enum {string}
             */
            media_kind: "PHOTO" | "VIDEO_FRAME";
            /**
             * Session Id
             * Format: uuid
             */
            session_id: string;
            /**
             * Spectral Band
             * @enum {string}
             */
            spectral_band: "RGB" | "THERMAL";
            /** Width Px */
            width_px: number;
        };
        /** CaptureIn */
        CaptureIn: {
            /** Captured From */
            captured_from?: string | null;
            /** Captured To */
            captured_to?: string | null;
            /** Mission Id */
            mission_id?: string | null;
            /**
             * Phase
             * @enum {string}
             */
            phase: "PRE_EVENT" | "POST_EVENT";
            /** Provider */
            provider?: string | null;
            /**
             * Source Type
             * @enum {string}
             */
            source_type: "DRONE" | "SATELLITE" | "SIMULATION" | "FIELD_PHONE";
        };
        /** CaptureSession */
        CaptureSession: {
            /** Captured From */
            captured_from: string | null;
            /** Captured To */
            captured_to: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Mission Id */
            mission_id: string | null;
            /**
             * Phase
             * @enum {string}
             */
            phase: "PRE_EVENT" | "POST_EVENT";
            /** Provider */
            provider: string | null;
            /**
             * Source Type
             * @enum {string}
             */
            source_type: "DRONE" | "SATELLITE" | "SIMULATION" | "FIELD_PHONE";
            /**
             * Status
             * @enum {string}
             */
            status: "UPLOADING" | "PROCESSING" | "READY" | "FAILED";
        };
        /** CaptureSummary */
        CaptureSummary: {
            /** Captured From */
            captured_from: string | null;
            /** Captured To */
            captured_to: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Excluded */
            excluded: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Missing Gps */
            missing_gps: number;
            /** Mission Id */
            mission_id: string | null;
            /** Own Duplicates */
            own_duplicates: number;
            /**
             * Phase
             * @enum {string}
             */
            phase: "PRE_EVENT" | "POST_EVENT";
            /** Provider */
            provider: string | null;
            /** Raster Count */
            raster_count: number;
            /**
             * Source Type
             * @enum {string}
             */
            source_type: "DRONE" | "SATELLITE" | "SIMULATION" | "FIELD_PHONE";
            /**
             * Status
             * @enum {string}
             */
            status: "UPLOADING" | "PROCESSING" | "READY" | "FAILED";
            /** Valid */
            valid: number;
        };
        /** Case */
        Case: {
            /** Assigned Mission Id */
            assigned_mission_id: string | null;
            /** Building Id */
            building_id: string | null;
            /** Citizen Request Id */
            citizen_request_id: string | null;
            /** Closed At */
            closed_at: string | null;
            /** Code */
            code: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Inside Danger Zone */
            inside_danger_zone: boolean;
            /** Is Outdated */
            is_outdated: boolean;
            /** Last Seen At */
            last_seen_at: string | null;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Error M */
            location_error_m: number | null;
            /** People Count */
            people_count: number;
            /** Reported By */
            reported_by: string | null;
            /**
             * Source
             * @enum {string}
             */
            source: "AI_DETECTION" | "CITIZEN_REQUEST" | "RESPONDER_REPORT";
            /**
             * Status
             * @enum {string}
             */
            status: "DETECTED" | "VERIFIED" | "ASSIGNED" | "EN_ROUTE" | "ON_SCENE" | "RESCUED" | "TRANSPORTED" | "DECEASED" | "FALSE_ALARM";
            /** Track Id */
            track_id: string | null;
            /** Transported To Facility Id */
            transported_to_facility_id: string | null;
            /** Triage */
            triage: ("IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT") | "UNTRIAGED";
            /** Triage Colour */
            triage_colour: string;
            /** Verified At */
            verified_at: string | null;
            /** Verified By */
            verified_by: string | null;
        };
        /** CaseAssign */
        CaseAssign: {
            /**
             * Mission Id
             * Format: uuid
             */
            mission_id: string;
        };
        /** CaseReceipt */
        CaseReceipt: {
            /**
             * Case Id
             * Format: uuid
             */
            case_id: string;
            /** Event Id */
            event_id?: number | null;
        };
        /** CaseReport */
        CaseReport: {
            /** Building Id */
            building_id?: string | null;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Error M */
            location_error_m: number;
            /** Note */
            note?: string | null;
            /** People Count */
            people_count: number;
            /** Triage */
            triage?: ("IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT") | null;
        };
        /** CaseVerify */
        CaseVerify: {
            /** Note */
            note?: string | null;
        };
        /**
         * CatchUpOut
         * @description Missed events after ``since``, filtered exactly like the stream.
         */
        CatchUpOut: {
            /** Events */
            events: components["schemas"]["EventOut"][];
            /**
             * Next Since
             * @description Send as ?since= next time; moves past filtered events.
             */
            next_since: number;
            /**
             * Resync Required
             * @description The cursor is older than the retained events: reload the incident, then continue from next_since.
             */
            resync_required: boolean;
        };
        /** Challenge */
        Challenge: {
            /**
             * Challenge Id
             * Format: uuid
             */
            challenge_id: string;
        };
        /** ChallengeOut */
        ChallengeOut: {
            /** Challenge Token */
            challenge_token: string;
        };
        /** Change */
        Change: {
            /** Note */
            note?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "CONFIRMED" | "MITIGATED" | "EXPIRED";
        };
        /** CitizenProfile */
        CitizenProfile: {
            /** Phone Verified At */
            phone_verified_at: string | null;
            /**
             * Preferred Language
             * @enum {string}
             */
            preferred_language: "ar" | "en";
        };
        /** CitizenVerify */
        CitizenVerify: {
            /**
             * Challenge Id
             * Format: uuid
             */
            challenge_id: string;
            /** Code */
            code: string;
            /** Phone */
            phone: string;
        };
        /** Complete */
        Complete: {
            /** Multipart Etags */
            multipart_etags?: components["schemas"]["Part"][] | null;
        };
        /** CompleteFileRequest */
        CompleteFileRequest: {
            /** Manifest Sha256 */
            manifest_sha256: string;
            /** Multipart Etags */
            multipart_etags?: components["schemas"]["Part"][] | null;
            /** Upload Generation */
            upload_generation: number;
        };
        /** Compute */
        Compute: {
            /**
             * Cost Profile Id
             * Format: uuid
             */
            cost_profile_id: string;
            /** Default Floors */
            default_floors?: number | null;
        };
        /** ConfirmIn */
        ConfirmIn: {
            /** Code */
            code: string;
        };
        /** ConfirmedPart */
        ConfirmedPart: {
            /** Etag */
            etag: string;
            /** Part Number */
            part_number: number;
            /** Size Bytes */
            size_bytes: number;
        };
        /** Convert */
        Convert: {
            /** Building Id */
            building_id?: string | null;
            /**
             * Force Create
             * @default false
             */
            force_create: boolean;
            /**
             * People Count
             * @default 1
             */
            people_count: number;
            /** Triage */
            triage?: ("IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT") | null;
        };
        /** Correction */
        Correction: {
            /** Altitude Agl M */
            altitude_agl_m?: number | null;
            camera_position: components["schemas"]["Pose"];
            /** Gps Accuracy M */
            gps_accuracy_m: number;
        };
        /** Cost */
        Cost: {
            /**
             * Assessment Id
             * Format: uuid
             */
            assessment_id: string;
            /** Assumptions */
            assumptions: {
                [key: string]: unknown;
            };
            /**
             * Building Id
             * Format: uuid
             */
            building_id: string;
            /**
             * Computed At
             * Format: date-time
             */
            computed_at: string;
            /** Cost High */
            cost_high: string;
            /** Cost Low */
            cost_low: string;
            /**
             * Cost Profile Id
             * Format: uuid
             */
            cost_profile_id: string;
            /** Currency */
            currency: string;
            /** Floor Area M2 */
            floor_area_m2: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Repair Ratio High */
            repair_ratio_high: string;
            /** Repair Ratio Low */
            repair_ratio_low: string;
        };
        /** CostProfile */
        CostProfile: {
            /** Currency */
            currency: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Region */
            region: string;
            /** Source */
            source: string;
            /**
             * Valid From
             * Format: date
             */
            valid_from: string;
        };
        /** Create */
        Create: {
            /**
             * Mission Type
             * @enum {string}
             */
            mission_type: "SEARCH_RESCUE" | "MEDICAL_EVACUATION" | "FIRE_SUPPRESSION" | "ROAD_SECURITY" | "DAMAGE_SURVEY" | "DRONE_SURVEY" | "EVACUATION";
            /**
             * Priority
             * @default 3
             */
            priority: number;
            /** Target Geom */
            target_geom?: components["schemas"]["ZonePoint"] | components["schemas"]["ZonePolygon"] | null;
            /** Target Zone Id */
            target_zone_id?: string | null;
            /** Title */
            title: string;
        };
        /** CreateFacility */
        CreateFacility: {
            /** Agency Id */
            agency_id?: string | null;
            /** Capacity Available */
            capacity_available?: number | null;
            /** Capacity Total */
            capacity_total?: number | null;
            /**
             * Facility Type
             * @enum {string}
             */
            facility_type: "HOSPITAL" | "FIELD_HOSPITAL" | "SHELTER" | "FIRE_STATION" | "POLICE_STATION";
            geom: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Name */
            name: string;
        };
        /** DamageSummary */
        DamageSummary: {
            /** Confirmed */
            confirmed: number;
            /** Count */
            count: number;
            /**
             * Damage Grade
             * @enum {string}
             */
            damage_grade: "NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED";
            /** Pending */
            pending: number;
        };
        /** Decision */
        Decision: {
            /** Case Id */
            case_id?: string | null;
            /** Hazard Id */
            hazard_id?: string | null;
            /** Observation Id */
            observation_id?: number | null;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED";
        };
        /** Detection */
        Detection: {
            /** Confidence */
            confidence: number;
            /**
             * Detected At
             * Format: date-time
             */
            detected_at: string;
            /** Id */
            id: number;
            /**
             * Image Id
             * Format: uuid
             */
            image_id: string;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Error M */
            location_error_m: number;
            /**
             * Posture
             * @enum {string}
             */
            posture: "STANDING" | "SITTING" | "LYING" | "UNKNOWN";
            /**
             * Review Status
             * @enum {string}
             */
            review_status: "PENDING" | "CONFIRMED" | "REJECTED";
            /** Track Id */
            track_id: string | null;
            /**
             * Visibility
             * @enum {string}
             */
            visibility: "FULL" | "PARTIAL" | "HEAD_ONLY" | "LIMBS_ONLY";
        };
        /** DetectionDetail */
        DetectionDetail: {
            /** Bbox H */
            bbox_h: number;
            /** Bbox W */
            bbox_w: number;
            /** Bbox X */
            bbox_x: number;
            /** Bbox Y */
            bbox_y: number;
            /** Confidence */
            confidence: number;
            /**
             * Detected At
             * Format: date-time
             */
            detected_at: string;
            /** Id */
            id: number;
            /**
             * Image Id
             * Format: uuid
             */
            image_id: string;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Error M */
            location_error_m: number;
            /** Model Name */
            model_name: string;
            /** Model Version */
            model_version: string;
            /** Occlusion Ratio */
            occlusion_ratio: number | null;
            /**
             * Posture
             * @enum {string}
             */
            posture: "STANDING" | "SITTING" | "LYING" | "UNKNOWN";
            /** Review Note */
            review_note: string | null;
            /**
             * Review Status
             * @enum {string}
             */
            review_status: "PENDING" | "CONFIRMED" | "REJECTED";
            /** Reviewed At */
            reviewed_at: string | null;
            /** Reviewed By */
            reviewed_by: string | null;
            /** Track Id */
            track_id: string | null;
            /**
             * Visibility
             * @enum {string}
             */
            visibility: "FULL" | "PARTIAL" | "HEAD_ONLY" | "LIMBS_ONLY";
        };
        /** DetectionReview */
        DetectionReview: {
            /**
             * Decision
             * @enum {string}
             */
            decision: "CONFIRMED" | "REJECTED";
            /** Note */
            note?: string | null;
        };
        /** DeviceInput */
        DeviceInput: {
            /**
             * Platform
             * @enum {string}
             */
            platform: "IOS" | "ANDROID" | "WEB";
            /** Push Token */
            push_token: string;
        };
        /** DeviceReceipt */
        DeviceReceipt: {
            /**
             * Device Id
             * Format: uuid
             */
            device_id: string;
        };
        /** Duplicate */
        Duplicate: {
            /**
             * Duplicate Of Id
             * Format: uuid
             */
            duplicate_of_id: string;
        };
        /** EditFacility */
        EditFacility: {
            /** Capacity Available */
            capacity_available?: number | null;
            /** Capacity Total */
            capacity_total?: number | null;
            geom?: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /** Name */
            name?: string | null;
        };
        /** EditMember */
        EditMember: {
            /** Is Leader */
            is_leader: boolean;
        };
        /** EnrollOut */
        EnrollOut: {
            /** Provisioning Uri */
            provisioning_uri: string;
        };
        /** Event */
        Event: {
            /** Actor Id */
            actor_id: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Event Type
             * @enum {string}
             */
            event_type: "STATUS" | "TRIAGE" | "NOTE" | "PHOTO" | "LOCATION";
            /** From Status */
            from_status: ("DETECTED" | "VERIFIED" | "ASSIGNED" | "EN_ROUTE" | "ON_SCENE" | "RESCUED" | "TRANSPORTED" | "DECEASED" | "FALSE_ALARM") | null;
            /** Id */
            id: number;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /** Media Id */
            media_id: string | null;
            /** Note */
            note: string | null;
            /** To Status */
            to_status: ("DETECTED" | "VERIFIED" | "ASSIGNED" | "EN_ROUTE" | "ON_SCENE" | "RESCUED" | "TRANSPORTED" | "DECEASED" | "FALSE_ALARM") | null;
            /** Triage */
            triage: ("IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT") | "UNTRIAGED" | null;
        };
        /**
         * EventOut
         * @description The envelope of one event, as sent on the stream and in a catch-up.
         */
        EventOut: {
            /**
             * Correlation Id
             * Format: uuid
             */
            correlation_id: string;
            /**
             * Id
             * @description The per-incident cursor, gap-free in commit order.
             */
            id: number;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /**
             * Occurred At
             * Format: date-time
             */
            occurred_at: string;
            /** Payload */
            payload: {
                [key: string]: components["schemas"]["JsonValue"];
            };
            /** Schema Version */
            schema_version: number;
            /** Type */
            type: string;
        };
        /** Evidence */
        Evidence: {
            /** Metrics */
            metrics?: {
                [key: string]: number;
            } | null;
            /** Training Datasets */
            training_datasets?: string[] | null;
            /** Weights Sha256 */
            weights_sha256?: string | null;
            /** Weights Uri */
            weights_uri?: string | null;
        };
        /** ExportFeature */
        ExportFeature: {
            /** Geometry */
            geometry: {
                [key: string]: unknown;
            } | null;
            /** Id */
            id: string;
            properties: components["schemas"]["ExportProperties"];
            /**
             * Type
             * @constant
             */
            type: "Feature";
        };
        /** ExportProperties */
        ExportProperties: {
            /** Category */
            category: string | null;
        };
        /** Facility */
        Facility: {
            /** Agency Id */
            agency_id: string | null;
            /** Capacity Available */
            capacity_available: number | null;
            /** Capacity Total */
            capacity_total: number | null;
            /** Distance M */
            distance_m: number | null;
            /**
             * Facility Type
             * @enum {string}
             */
            facility_type: "HOSPITAL" | "FIELD_HOSPITAL" | "SHELTER" | "FIRE_STATION" | "POLICE_STATION";
            geom: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
        };
        /** FeatureCollection */
        FeatureCollection: {
            /** Features */
            features: components["schemas"]["ExportFeature"][];
            /**
             * Type
             * @constant
             */
            type: "FeatureCollection";
        };
        /**
         * FieldError
         * @description Where a request was invalid and why; the submitted value is never echoed (X3).
         */
        FieldError: {
            /** Loc */
            loc: string[];
            /** Type */
            type: string;
        };
        /** FileAccepted */
        FileAccepted: {
            /**
             * File Id
             * Format: uuid
             */
            file_id: string;
            /**
             * State
             * @enum {string}
             */
            state: "DECLARED" | "UPLOADING" | "UPLOADED" | "VERIFIED" | "SKIPPED" | "REJECTED";
            /** Status Url */
            status_url: string;
        };
        /** FileDownload */
        FileDownload: {
            /** Download Url */
            download_url: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * File Id
             * Format: uuid
             */
            file_id: string;
            /** Mime Type */
            mime_type: string | null;
            /** Relative Path */
            relative_path: string;
        };
        /** FileParts */
        FileParts: {
            /** Confirmed */
            confirmed: components["schemas"]["ConfirmedPart"][];
            /**
             * File Id
             * Format: uuid
             */
            file_id: string;
            /** Part Size */
            part_size: number;
            /** Total Parts */
            total_parts: number;
            /** Upload Generation */
            upload_generation: number;
        };
        /** Fix */
        Fix: {
            /** Accuracy M */
            accuracy_m: number;
            /** Battery Pct */
            battery_pct?: number | null;
            geom: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Heading Deg */
            heading_deg?: number | null;
            /** Mission Id */
            mission_id?: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Speed Mps */
            speed_mps?: number | null;
        };
        /** Footprint */
        Footprint: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ][][];
            /**
             * Type
             * @constant
             */
            type: "Polygon";
        };
        /** GrantAccess */
        GrantAccess: {
            /**
             * Expires At
             * @description DIRECT: when access ends. INVITE: the deadline to answer, 24 hours if unset.
             */
            expires_at?: string | null;
            /**
             * Mode
             * @default DIRECT
             * @enum {string}
             */
            mode: "DIRECT" | "INVITE";
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** Hazard */
        Hazard: {
            /** Expires At */
            expires_at: string | null;
            /** Geom */
            geom: components["schemas"]["rescuevision_api__hazards__schemas__Point"] | components["schemas"]["Polygon"] | components["schemas"]["MultiPolygonIn"];
            /**
             * Hazard Type
             * @enum {string}
             */
            hazard_type: "FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Location Error M */
            location_error_m: number | null;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /**
             * Origin
             * @enum {string}
             */
            origin: "AI_DETECTED" | "RESPONDER_REPORTED" | "CITIZEN_REPORTED";
            /** Severity */
            severity: number;
            /**
             * Status
             * @enum {string}
             */
            status: "SUSPECTED" | "CONFIRMED" | "MITIGATED" | "EXPIRED";
        };
        /** Help */
        Help: {
            /** Description */
            description?: string | null;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Accuracy M */
            location_accuracy_m: number;
            /** Media Ids */
            media_ids?: string[];
            /** People Count */
            people_count?: number | null;
            /**
             * Request Type
             * @enum {string}
             */
            request_type: "TRAPPED" | "INJURED" | "MEDICAL" | "FIRE" | "HAZARD" | "MISSING_PERSON" | "OTHER";
        };
        /** HelpPhoto */
        HelpPhoto: {
            /** Client Sha256 */
            client_sha256?: string | null;
            /**
             * Declared Mime
             * @enum {string}
             */
            declared_mime: "image/jpeg" | "image/png" | "image/webp";
            /**
             * Multipart
             * @default false
             */
            multipart: boolean;
            /** Size Bytes */
            size_bytes: number;
        };
        /** HelpReceipt */
        HelpReceipt: {
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
        };
        /** HelpRequest */
        HelpRequest: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Rejection Reason */
            rejection_reason: string | null;
            /**
             * Request Type
             * @enum {string}
             */
            request_type: "TRAPPED" | "INJURED" | "MEDICAL" | "FIRE" | "HAZARD" | "MISSING_PERSON" | "OTHER";
            /**
             * Status
             * @enum {string}
             */
            status: "RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED";
        };
        /** History */
        History: {
            /**
             * Changed At
             * Format: date-time
             */
            changed_at: string;
            /** Changed By */
            changed_by: string | null;
            /** From Status */
            from_status: ("PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED") | null;
            /** Id */
            id: number;
            /** Note */
            note: string | null;
            /**
             * To Status
             * @enum {string}
             */
            to_status: "PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
        };
        /** ImageDetail */
        ImageDetail: {
            /** Altitude Agl M */
            altitude_agl_m: number | null;
            camera_position: components["schemas"]["Pose"] | null;
            /** Captured At */
            captured_at: string | null;
            /** Download Url */
            download_url?: string | null;
            /** Excluded */
            excluded: boolean;
            /** Excluded Reason */
            excluded_reason: string | null;
            /** Frame Index */
            frame_index: number | null;
            /** Gimbal Pitch */
            gimbal_pitch: number | null;
            /** Gimbal Roll */
            gimbal_roll: number | null;
            /** Gimbal Yaw */
            gimbal_yaw: number | null;
            /** Gps Accuracy M */
            gps_accuracy_m: number | null;
            /** Gsd Cm */
            gsd_cm: number | null;
            /** Height Px */
            height_px: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Media Kind
             * @enum {string}
             */
            media_kind: "PHOTO" | "VIDEO_FRAME";
            /**
             * Session Id
             * Format: uuid
             */
            session_id: string;
            /**
             * Spectral Band
             * @enum {string}
             */
            spectral_band: "RGB" | "THERMAL";
            /** Width Px */
            width_px: number;
        };
        /** Import */
        Import: {
            /** Client Sha256 */
            client_sha256?: string | null;
            /**
             * Declared Mime
             * @enum {string}
             */
            declared_mime: "image/tiff" | "application/geo+json" | "application/zip";
            /**
             * Multipart
             * @default false
             */
            multipart: boolean;
            /**
             * Purpose
             * @enum {string}
             */
            purpose: "RASTER_PRODUCT" | "BASE_MAP_IMPORT";
            /** Size Bytes */
            size_bytes: number;
        };
        /** ImportInput */
        ImportInput: {
            /** Intent Id */
            intent_id?: string | null;
            /**
             * Source
             * @enum {string}
             */
            source: "OSM" | "OVERTURE";
        };
        /** IncidentCreate */
        IncidentCreate: {
            area: components["schemas"]["MultiPolygonIn"];
            /**
             * Confirm Overlap
             * @default false
             */
            confirm_overlap: boolean;
            /**
             * Disaster Type
             * @enum {string}
             */
            disaster_type: "EARTHQUAKE" | "FLOOD" | "FIRE" | "STORM" | "TSUNAMI" | "LANDSLIDE" | "EXPLOSION" | "OTHER";
            /** Name */
            name: string;
            /** Severity */
            severity: number;
        };
        /** IncidentEdit */
        IncidentEdit: {
            area?: components["schemas"]["MultiPolygonIn"] | null;
            /** Name */
            name?: string | null;
            /** Severity */
            severity?: number | null;
        };
        /** Intake */
        Intake: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Description */
            description: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Accuracy M */
            location_accuracy_m: number | null;
            /** People Count */
            people_count: number | null;
            /** Rejection Reason */
            rejection_reason: string | null;
            /**
             * Request Type
             * @enum {string}
             */
            request_type: "TRAPPED" | "INJURED" | "MEDICAL" | "FIRE" | "HAZARD" | "MISSING_PERSON" | "OTHER";
            /**
             * Status
             * @enum {string}
             */
            status: "RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED";
        };
        /** IntakeDetail */
        IntakeDetail: {
            /** Candidates */
            candidates: string[];
            /**
             * Citizen Id
             * Format: uuid
             * @description For the platform admin, if the account is abusive.
             */
            citizen_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Description */
            description: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Accuracy M */
            location_accuracy_m: number | null;
            /** Media Ids */
            media_ids: string[];
            /** People Count */
            people_count: number | null;
            /** Rejection Reason */
            rejection_reason: string | null;
            /**
             * Request Type
             * @enum {string}
             */
            request_type: "TRAPPED" | "INJURED" | "MEDICAL" | "FIRE" | "HAZARD" | "MISSING_PERSON" | "OTHER";
            /**
             * Status
             * @enum {string}
             */
            status: "RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED";
        };
        /** InvitationAnswer */
        InvitationAnswer: {
            /** Accept */
            accept: boolean;
            /** Version */
            version: number;
        };
        /** InvitationReceipt */
        InvitationReceipt: {
            /** Accepted */
            accepted: boolean;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * @description Only after acceptance.
             */
            incident_id: string | null;
            /**
             * Kind
             * @enum {string}
             */
            kind: "STAFF" | "AGENCY";
        };
        /** Invite */
        Invite: {
            /**
             * Agency Id
             * Format: uuid
             */
            agency_id: string;
        };
        /** InviteIn */
        InviteIn: {
            /**
             * Agency Id
             * @description Defaults to the inviter's agency; none for a platform admin.
             */
            agency_id?: string | null;
            /** Badge Number */
            badge_number?: string | null;
            /** Email */
            email: string;
            /** Full Name */
            full_name: string;
            /** Job Title */
            job_title?: string | null;
            /** Phone */
            phone?: string | null;
            /** Role Code */
            role_code: string;
        };
        /** InvitedOut */
        InvitedOut: {
            /**
             * Invitation Queued
             * @description False when the e-mail could not be queued (the server is busy): resend it.
             */
            invitation_queued: boolean;
            user: components["schemas"]["UserOut"];
        };
        /** Job */
        Job: {
            /** Error Code */
            error_code: string | null;
            /** Finished At */
            finished_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /**
             * Job Type
             * @enum {string}
             */
            job_type: "ANALYZE" | "STITCH" | "EMBED" | "ROUTE" | "REPORT" | "IMPORT_BUILDINGS" | "IMPORT_ROADS" | "REGISTER_RASTER";
            /** Progress Pct */
            progress_pct: number;
            /**
             * Queued At
             * Format: date-time
             */
            queued_at: string;
            /** Retried From Job Id */
            retried_from_job_id: string | null;
            /** Session Id */
            session_id: string | null;
            /** Started At */
            started_at: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
        };
        /** JobDetail */
        JobDetail: {
            /** Error Code */
            error_code: string | null;
            /** Finished At */
            finished_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Inference Run Ids */
            inference_run_ids: string[];
            /**
             * Job Type
             * @enum {string}
             */
            job_type: "ANALYZE" | "STITCH" | "EMBED" | "ROUTE" | "REPORT" | "IMPORT_BUILDINGS" | "IMPORT_ROADS" | "REGISTER_RASTER";
            /** Progress Pct */
            progress_pct: number;
            /**
             * Queued At
             * Format: date-time
             */
            queued_at: string;
            /** Retried From Job Id */
            retried_from_job_id: string | null;
            /** Session Id */
            session_id: string | null;
            /** Skipped Low Resolution */
            skipped_low_resolution: number;
            /** Started At */
            started_at: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
        };
        JsonValue: unknown;
        /** Latest */
        Latest: {
            /** Accuracy M */
            accuracy_m: number;
            /** Age Seconds */
            age_seconds: number;
            /** Agency Type */
            agency_type?: ("GOVERNMENT" | "POLICE" | "EMS" | "FIRE") | null;
            /** Call Sign */
            call_sign?: string | null;
            /** Full Name */
            full_name?: string | null;
            geom: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Is Stale */
            is_stale: boolean;
            /** Mission Id */
            mission_id: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Team Name */
            team_name?: string | null;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** LayerInfo */
        LayerInfo: {
            /** Count */
            count: number;
            /** Layer */
            layer: string;
            /** Updated At */
            updated_at: string | null;
        };
        /** Layout */
        Layout: {
            /**
             * Accent
             * @enum {string}
             */
            accent: "platform" | "government" | "police" | "ems" | "fire";
            /** Filters */
            filters: {
                [key: string]: string;
            };
            /** Layers */
            layers: ("cases" | "routes" | "hazards" | "roads" | "zones" | "damage")[];
            /** Widgets */
            widgets: components["schemas"]["Widget"][];
        };
        /** Line */
        Line: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ][];
            /**
             * Type
             * @constant
             */
            type: "LineString";
        };
        /** LinkCase */
        LinkCase: {
            /**
             * Existing Case Id
             * Format: uuid
             */
            existing_case_id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            outcome: "LINK_CASE";
        };
        /** Locale */
        Locale: {
            /**
             * Locale
             * @default en
             * @enum {string}
             */
            locale: "en" | "ar";
        };
        /** LocationEvent */
        LocationEvent: {
            /**
             * Event Type
             * @constant
             */
            event_type: "LOCATION";
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Note */
            note?: string | null;
        };
        /** LoggedOut */
        LoggedOut: {
            /**
             * Revoked
             * @default true
             * @constant
             */
            revoked: true;
        };
        /** LoginIn */
        LoginIn: {
            /**
             * Client Type
             * @enum {string}
             */
            client_type: "WEB" | "MOBILE";
            /** Device Info */
            device_info?: string | null;
            /** Email */
            email: string;
            /** Password */
            password: string;
        };
        /** LogoutIn */
        LogoutIn: {
            /**
             * All Sessions
             * @default false
             */
            all_sessions: boolean;
        };
        /** MapInfo */
        MapInfo: {
            /** Ai Unavailable */
            ai_unavailable: boolean;
            /** Layers */
            layers: components["schemas"]["LayerInfo"][];
        };
        /** MarkRead */
        MarkRead: {
            /** All Before */
            all_before?: string | null;
            /** Incident Id */
            incident_id?: string | null;
            /** Notification Ids */
            notification_ids?: string[] | null;
        };
        /** Marked */
        Marked: {
            /** Updated */
            updated: number;
        };
        /** MaskProvenance */
        MaskProvenance: {
            /** Model Digest */
            model_digest: string;
            /** Model Name */
            model_name: string;
            /** Model Version */
            model_version: string;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /**
             * Source Raster Id
             * Format: uuid
             */
            source_raster_id: string;
            /**
             * Task
             * @enum {string}
             */
            task: "BUILDING_SEGMENTATION" | "DAMAGE_CLASSIFICATION" | "CHANGE_DETECTION" | "PERSON_DETECTION" | "PERSON_TRACKING" | "ROAD_CONDITION" | "HAZARD_SEGMENTATION" | "FIRE_SMOKE_DETECTION" | "IMAGE_EMBEDDING";
        };
        /** Match */
        Match: {
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Similarity */
            similarity: number;
        };
        /** MeOut */
        MeOut: {
            agency: components["schemas"]["rescuevision_api__identity__router__AgencyOut"] | null;
            /** Email */
            email: string;
            /** Full Name */
            full_name: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Mfa Enabled */
            mfa_enabled: boolean;
            /** Permissions */
            permissions: string[];
            /** Phone */
            phone: string | null;
            /** Role Code */
            role_code: string;
        };
        /** MeUpdateIn */
        MeUpdateIn: {
            /** Current Password */
            current_password?: string | null;
            /** Full Name */
            full_name?: string | null;
            /** New Password */
            new_password?: string | null;
            /** Phone */
            phone?: string | null;
        };
        /** MeUpdateOut */
        MeUpdateOut: {
            me: components["schemas"]["MeOut"];
            /**
             * Signed Out
             * @description True when the password changed: every session has ended.
             */
            signed_out: boolean;
        };
        /** MediaDownload */
        MediaDownload: {
            /** Expires In */
            expires_in: number;
            /** Url */
            url: string;
        };
        /** Member */
        Member: {
            /**
             * Full Name
             * @description The member's name; null when the caller may not see that user.
             */
            full_name: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Leader */
            is_leader: boolean;
            /**
             * Joined At
             * Format: date-time
             */
            joined_at: string;
            /** Left At */
            left_at: string | null;
            /**
             * Role Code
             * @description The member's role; null when the caller may not see that user.
             */
            role_code: string | null;
            /**
             * Team Id
             * Format: uuid
             */
            team_id: string;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** Mission */
        Mission: {
            /**
             * Agency Id
             * Format: uuid
             */
            agency_id: string;
            /** Code */
            code: string;
            /** Completed At */
            completed_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /**
             * Mission Type
             * @enum {string}
             */
            mission_type: "SEARCH_RESCUE" | "MEDICAL_EVACUATION" | "FIRE_SUPPRESSION" | "ROAD_SECURITY" | "DAMAGE_SURVEY" | "DRONE_SURVEY" | "EVACUATION";
            /** Priority */
            priority: number;
            /** Started At */
            started_at: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
            /** Target Geom */
            target_geom: components["schemas"]["ZonePoint"] | components["schemas"]["ZonePolygon"] | null;
            /** Target Zone Id */
            target_zone_id: string | null;
            /** Title */
            title: string;
        };
        /** Model */
        Model: {
            /** Architecture */
            architecture: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Active */
            is_active: boolean;
            /** Metrics */
            metrics: {
                [key: string]: unknown;
            } | null;
            /** Name */
            name: string;
            /** Revision */
            revision: string;
            /**
             * Task
             * @enum {string}
             */
            task: "BUILDING_SEGMENTATION" | "DAMAGE_CLASSIFICATION" | "CHANGE_DETECTION" | "PERSON_DETECTION" | "PERSON_TRACKING" | "ROAD_CONDITION" | "HAZARD_SEGMENTATION" | "FIRE_SMOKE_DETECTION" | "IMAGE_EMBEDDING";
            /** Training Datasets */
            training_datasets: string[];
            /** Version */
            version: string;
            /** Weights Sha256 */
            weights_sha256: string | null;
        };
        /**
         * MultiPolygonIn
         * @description ``{"type": "MultiPolygon", "coordinates": [[[[lon, lat], ...]]]}``: every
         *     ring closed (its last position repeats its first), at most
         *     ``MAX_AREA_POSITIONS`` positions in all.
         */
        MultiPolygonIn: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ][][][];
            /**
             * Type
             * @constant
             */
            type: "MultiPolygon";
        };
        /** NewCase */
        NewCase: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            outcome: "NEW_CASE";
            /** People Count */
            people_count?: number | null;
            /**
             * Triage
             * @default UNTRIAGED
             * @enum {string}
             */
            triage: "IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT" | "UNTRIAGED";
        };
        /** NewProfile */
        NewProfile: {
            /** Currency */
            currency: string;
            /** Name */
            name: string;
            /** Region */
            region: string;
            /** Repair Ratios */
            repair_ratios?: components["schemas"]["Repair-Input"][];
            /** Source */
            source: string;
            /** Unit Rates */
            unit_rates?: components["schemas"]["UnitRate-Input"][];
            /**
             * Valid From
             * Format: date
             */
            valid_from: string;
        };
        /** NoteEvent */
        NoteEvent: {
            /**
             * Event Type
             * @constant
             */
            event_type: "NOTE";
            /** Note */
            note: string;
        };
        /** Notification */
        Notification: {
            /** Alert Id */
            alert_id: string | null;
            /** Body */
            body: string;
            /** Case Id */
            case_id: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Incident Id */
            incident_id: string | null;
            /**
             * Kind
             * @enum {string}
             */
            kind: "HAZARD_ALERT" | "SOS" | "ASSIGNMENT" | "ROUTE_CHANGED" | "CASE_UPDATE" | "INVITATION";
            /** Mission Id */
            mission_id: string | null;
            /** Read At */
            read_at: string | null;
            /** Route Id */
            route_id: string | null;
            /** Severity */
            severity: number;
            /** Sos Id */
            sos_id: string | null;
            /** Title */
            title: string;
        };
        /** Observation */
        Observation: {
            /** Citizen Request Id */
            citizen_request_id: string | null;
            /** Condition */
            condition: ("CLEAR" | "DAMAGED" | "DEBRIS" | "FLOODED" | "BLOCKED" | "UNKNOWN") | "HAZARD_CLOSED";
            /** Id */
            id: number;
            /** Inference Run Id */
            inference_run_id: string | null;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Reported By */
            reported_by: string | null;
            /** Water Depth Cm */
            water_depth_cm: number | null;
        };
        /** ObservationInput */
        ObservationInput: {
            /**
             * Condition
             * @enum {string}
             */
            condition: "CLEAR" | "DAMAGED" | "DEBRIS" | "FLOODED" | "BLOCKED" | "UNKNOWN";
            /** Observed At */
            observed_at?: string | null;
            /** Water Depth Cm */
            water_depth_cm?: number | null;
        };
        /** Option */
        Option: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ][];
            /** Est Travel S */
            est_travel_s: number;
            /** Length M */
            length_m: number;
            /** Rank */
            rank: number;
            /** Reversed Edges */
            reversed_edges: boolean[];
            /** Segment Ids */
            segment_ids: number[];
            /**
             * Steps
             * @default []
             */
            steps: components["schemas"]["Step"][];
            /** Unverified */
            unverified: number[];
        };
        /** Page[AccountInvitation] */
        Page_AccountInvitation_: {
            /** Items */
            items: components["schemas"]["AccountInvitation"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[ActiveAlert] */
        Page_ActiveAlert_: {
            /** Items */
            items: components["schemas"]["ActiveAlert"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[AgencySummaryOut] */
        Page_AgencySummaryOut_: {
            /** Items */
            items: components["schemas"]["AgencySummaryOut"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Assessment] */
        Page_Assessment_: {
            /** Items */
            items: components["schemas"]["Assessment"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Asset] */
        Page_Asset_: {
            /** Items */
            items: components["schemas"]["Asset"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[AssignmentCandidate] */
        Page_AssignmentCandidate_: {
            /** Items */
            items: components["schemas"]["AssignmentCandidate"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[AuditEntryOut] */
        Page_AuditEntryOut_: {
            /** Items */
            items: components["schemas"]["AuditEntryOut"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[BatchArtifact] */
        Page_BatchArtifact_: {
            /** Items */
            items: components["schemas"]["BatchArtifact"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[BatchFile] */
        Page_BatchFile_: {
            /** Items */
            items: components["schemas"]["BatchFile"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[BatchProposal] */
        Page_BatchProposal_: {
            /** Items */
            items: components["schemas"]["BatchProposal"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[BatchStep] */
        Page_BatchStep_: {
            /** Items */
            items: components["schemas"]["BatchStep"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[BatchSummary] */
        Page_BatchSummary_: {
            /** Items */
            items: components["schemas"]["BatchSummary"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Building] */
        Page_Building_: {
            /** Items */
            items: components["schemas"]["Building"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[CaptureImage] */
        Page_CaptureImage_: {
            /** Items */
            items: components["schemas"]["CaptureImage"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[CaptureSession] */
        Page_CaptureSession_: {
            /** Items */
            items: components["schemas"]["CaptureSession"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Case] */
        Page_Case_: {
            /** Items */
            items: components["schemas"]["Case"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[CostProfile] */
        Page_CostProfile_: {
            /** Items */
            items: components["schemas"]["CostProfile"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Cost] */
        Page_Cost_: {
            /** Items */
            items: components["schemas"]["Cost"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Detection] */
        Page_Detection_: {
            /** Items */
            items: components["schemas"]["Detection"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Event] */
        Page_Event_: {
            /** Items */
            items: components["schemas"]["Event"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Facility] */
        Page_Facility_: {
            /** Items */
            items: components["schemas"]["Facility"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Hazard] */
        Page_Hazard_: {
            /** Items */
            items: components["schemas"]["Hazard"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[HelpRequest] */
        Page_HelpRequest_: {
            /** Items */
            items: components["schemas"]["HelpRequest"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[History] */
        Page_History_: {
            /** Items */
            items: components["schemas"]["History"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Intake] */
        Page_Intake_: {
            /** Items */
            items: components["schemas"]["Intake"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Job] */
        Page_Job_: {
            /** Items */
            items: components["schemas"]["Job"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Latest] */
        Page_Latest_: {
            /** Items */
            items: components["schemas"]["Latest"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Member] */
        Page_Member_: {
            /** Items */
            items: components["schemas"]["Member"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Mission] */
        Page_Mission_: {
            /** Items */
            items: components["schemas"]["Mission"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Model] */
        Page_Model_: {
            /** Items */
            items: components["schemas"]["Model"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Notification] */
        Page_Notification_: {
            /** Items */
            items: components["schemas"]["Notification"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Observation] */
        Page_Observation_: {
            /** Items */
            items: components["schemas"]["Observation"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Raster] */
        Page_Raster_: {
            /** Items */
            items: components["schemas"]["Raster"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[ReportSummary] */
        Page_ReportSummary_: {
            /** Items */
            items: components["schemas"]["ReportSummary"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[RosterEntry] */
        Page_RosterEntry_: {
            /** Items */
            items: components["schemas"]["RosterEntry"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Rule] */
        Page_Rule_: {
            /** Items */
            items: components["schemas"]["Rule"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Sample] */
        Page_Sample_: {
            /** Items */
            items: components["schemas"]["Sample"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Segment] */
        Page_Segment_: {
            /** Items */
            items: components["schemas"]["Segment"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Team] */
        Page_Team_: {
            /** Items */
            items: components["schemas"]["Team"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Track] */
        Page_Track_: {
            /** Items */
            items: components["schemas"]["Track"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Unmatched] */
        Page_Unmatched_: {
            /** Items */
            items: components["schemas"]["Unmatched"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[UserOut] */
        Page_UserOut_: {
            /** Items */
            items: components["schemas"]["UserOut"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Vehicle] */
        Page_Vehicle_: {
            /** Items */
            items: components["schemas"]["Vehicle"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Zone] */
        Page_Zone_: {
            /** Items */
            items: components["schemas"]["rescuevision_api__incidents__schemas__Zone"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Part */
        Part: {
            /** Etag */
            etag: string;
            /** Part Number */
            part_number: number;
        };
        /** Participant */
        Participant: {
            /**
             * Agency Id
             * Format: uuid
             */
            agency_id: string;
            /** Agency Name */
            agency_name: string;
            /** Agency Type */
            agency_type?: ("GOVERNMENT" | "POLICE" | "EMS" | "FIRE") | null;
            /**
             * Invited At
             * Format: date-time
             */
            invited_at: string;
            /** Joined At */
            joined_at: string | null;
            /**
             * Participation
             * @enum {string}
             */
            participation: "LEAD" | "SUPPORT";
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "INVITED" | "WITHDRAWN";
        };
        /** Partner */
        Partner: {
            /**
             * Asset Id
             * Format: uuid
             */
            asset_id: string;
            /**
             * Power State
             * @enum {string}
             */
            power_state: "UNKNOWN" | "ENERGIZED" | "DE_ENERGIZED";
            /** Treated As Energized */
            treated_as_energized: boolean;
        };
        /** Patch */
        Patch: {
            /** Building Id */
            building_id?: string | null;
            location?: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /** Location Error M */
            location_error_m?: number | null;
            /** People Count */
            people_count?: number | null;
            /** Transported To Facility Id */
            transported_to_facility_id?: string | null;
        };
        /** PermissionOut */
        PermissionOut: {
            /** Code */
            code: string;
            /** Description */
            description: string;
        };
        /** Photo */
        Photo: {
            /** Client Sha256 */
            client_sha256?: string | null;
            /**
             * Declared Mime
             * @enum {string}
             */
            declared_mime: "image/jpeg" | "image/png" | "image/webp";
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /**
             * Multipart
             * @default false
             */
            multipart: boolean;
            purpose: components["schemas"]["PhotoPurpose"];
            /** Size Bytes */
            size_bytes: number;
        };
        /** PhotoEvent */
        PhotoEvent: {
            /**
             * Event Type
             * @constant
             */
            event_type: "PHOTO";
            /**
             * Media Id
             * Format: uuid
             */
            media_id: string;
            /** Note */
            note?: string | null;
        };
        /** @enum {string} */
        PhotoPurpose: "CASE_PHOTO" | "SOS_PHOTO" | "HAZARD_PHOTO";
        /** Plan */
        Plan: {
            /** Blocking Segments */
            blocking_segments: number[];
            /** Options */
            options: components["schemas"]["Option"][];
        };
        /** Polygon */
        Polygon: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ][][];
            /**
             * Type
             * @constant
             */
            type: "Polygon";
        };
        /** Pose */
        Pose: {
            /** Altitude */
            altitude: number;
            /** Lat */
            lat: number;
            /** Lon */
            lon: number;
        };
        /** PowerState */
        PowerState: {
            /**
             * Asset Id
             * Format: uuid
             */
            asset_id: string;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /**
             * Power State
             * @enum {string}
             */
            power_state: "UNKNOWN" | "ENERGIZED" | "DE_ENERGIZED";
        };
        /** PowerStates */
        PowerStates: {
            /** Updates */
            updates: components["schemas"]["PowerState"][];
        };
        /** PowerStatesApplied */
        PowerStatesApplied: {
            /**
             * Accepted
             * @description Assets changed. An older reading changes nothing.
             */
            accepted: number;
            /** Alert Ids */
            alert_ids: string[];
        };
        /** Preference */
        Preference: {
            /**
             * Preferred Language
             * @enum {string}
             */
            preferred_language: "ar" | "en";
        };
        /** PreflightAccepted */
        PreflightAccepted: {
            /**
             * Batch Id
             * Format: uuid
             */
            batch_id: string;
            /** Revision */
            revision: number;
            /** Status Url */
            status_url: string;
        };
        /** PreflightRequest */
        PreflightRequest: {
            /** Revision */
            revision: number;
        };
        /** Preset */
        Preset: {
            layout: components["schemas"]["Layout"];
            /** Version */
            version: number;
        };
        /**
         * ProblemDetails
         * @description The body of every error response.
         */
        ProblemDetails: {
            /** Code */
            code: string;
            /** Correlation Id */
            correlation_id: string | null;
            /** Errors */
            errors?: components["schemas"]["FieldError"][];
            /** Message Key */
            message_key: string;
            /** Status */
            status: number;
            /** Title */
            title: string;
            /** Type */
            type: string;
        };
        /** ProductIn */
        ProductIn: {
            bounds: components["schemas"]["Footprint"];
            /** Expected Sha256 */
            expected_sha256: string;
            /**
             * Intent Id
             * Format: uuid
             */
            intent_id: string;
            /**
             * Product Type
             * @enum {string}
             */
            product_type: "ORTHOMOSAIC" | "DSM" | "DTM" | "MESH_3D_TILES";
            /** Resolution M */
            resolution_m?: number | null;
        };
        /** ProfileDetail */
        ProfileDetail: {
            /** Currency */
            currency: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Region */
            region: string;
            /** Repair Ratios */
            repair_ratios: components["schemas"]["Repair-Output"][];
            /** Source */
            source: string;
            /** Unit Rates */
            unit_rates: components["schemas"]["UnitRate-Output"][];
            /**
             * Valid From
             * Format: date
             */
            valid_from: string;
        };
        /** Progress */
        Progress: {
            /** Note */
            note?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "EN_ROUTE" | "ON_SCENE" | "RESCUED" | "TRANSPORTED" | "DECEASED" | "FALSE_ALARM";
            /** Transported To Facility Id */
            transported_to_facility_id?: string | null;
            /** Triage */
            triage?: ("IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT") | null;
        };
        /** Proposal */
        Proposal: {
            /**
             * Damage Grade
             * @enum {string}
             */
            damage_grade: "NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED";
            /** Reason */
            reason: string;
        };
        /** ProposalLocation */
        ProposalLocation: {
            /** Lat */
            lat: number;
            /** Lon */
            lon: number;
        };
        /** ProposalReviewRequest */
        ProposalReviewRequest: {
            /** Correction */
            correction?: {
                [key: string]: string | number | boolean | null;
            } | null;
            /**
             * Decision
             * @enum {string}
             */
            decision: "CONFIRMED" | "CORRECTED" | "REJECTED";
            /** Reason */
            reason?: string | null;
            /** Version */
            version: number;
        };
        /** ProposalReviewed */
        ProposalReviewed: {
            /**
             * Proposal Id
             * Format: uuid
             */
            proposal_id: string;
            /**
             * Review State
             * @enum {string}
             */
            review_state: "CONFIRMED" | "CORRECTED" | "REJECTED";
            /** Version */
            version: number;
        };
        /** Proposed */
        Proposed: {
            /**
             * Assessment Id
             * Format: uuid
             */
            assessment_id: string;
        };
        /** RaiseAlert */
        RaiseAlert: {
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Error M */
            location_error_m: number;
            /** Media Id */
            media_id?: string | null;
            /** Message */
            message?: string | null;
        };
        /** Raster */
        Raster: {
            bounds: components["schemas"]["Footprint"];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Download Url */
            download_url?: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Product Type
             * @enum {string}
             */
            product_type: "ORTHOMOSAIC" | "DSM" | "DTM" | "POINT_CLOUD" | "MESH_3D_TILES" | "DAMAGE_MASK" | "CHANGE_MASK" | "FLOOD_MASK";
            provenance?: components["schemas"]["MaskProvenance"] | null;
            /** Resolution M */
            resolution_m: number | null;
            /**
             * Session Id
             * Format: uuid
             */
            session_id: string;
        };
        /** ReactivatedOut */
        ReactivatedOut: {
            /**
             * Invitation Queued
             * @description Set when the user never chose a password: they are INVITED again and a new invitation was issued (false: resend it). Null otherwise.
             */
            invitation_queued: boolean | null;
            user: components["schemas"]["UserOut"];
        };
        /** RecoveryOut */
        RecoveryOut: {
            /** Recovery Codes */
            recovery_codes: string[];
        };
        /** RefreshIn */
        RefreshIn: {
            /** Refresh Token */
            refresh_token: string;
        };
        /** Register */
        Register: {
            /** Architecture */
            architecture: string;
            /** Metrics */
            metrics?: {
                [key: string]: number;
            } | null;
            /** Name */
            name: string;
            /**
             * Task
             * @enum {string}
             */
            task: "BUILDING_SEGMENTATION" | "DAMAGE_CLASSIFICATION" | "CHANGE_DETECTION" | "PERSON_DETECTION" | "PERSON_TRACKING" | "ROAD_CONDITION" | "HAZARD_SEGMENTATION" | "FIRE_SMOKE_DETECTION" | "IMAGE_EMBEDDING";
            /** Training Datasets */
            training_datasets?: string[] | null;
            /** Version */
            version: string;
            /** Weights Sha256 */
            weights_sha256?: string | null;
            /** Weights Uri */
            weights_uri?: string | null;
        };
        /** Reject */
        Reject: {
            /** Reason */
            reason: string;
        };
        /** RejectUnmatched */
        RejectUnmatched: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            action: "REJECT";
            /** Reason */
            reason: string;
        };
        /** Repair */
        "Repair-Input": {
            /**
             * Damage Grade
             * @enum {string}
             */
            damage_grade: "NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED";
            /** Ratio High */
            ratio_high: number | string;
            /** Ratio Low */
            ratio_low: number | string;
        };
        /** Repair */
        "Repair-Output": {
            /**
             * Damage Grade
             * @enum {string}
             */
            damage_grade: "NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED";
            /** Ratio High */
            ratio_high: string;
            /** Ratio Low */
            ratio_low: string;
        };
        /** Report */
        Report: {
            attributes?: components["schemas"]["Attributes"];
            /** Expires At */
            expires_at?: string | null;
            /** Geom */
            geom: components["schemas"]["rescuevision_api__hazards__schemas__Point"] | components["schemas"]["Polygon"];
            /**
             * Hazard Type
             * @enum {string}
             */
            hazard_type: "FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL";
            /** Location Error M */
            location_error_m: number;
            /** Media Id */
            media_id?: string | null;
            /** Severity */
            severity: number;
        };
        /** ReportAccepted */
        ReportAccepted: {
            /**
             * Job Id
             * Format: uuid
             */
            job_id: string;
            /** Status Url */
            status_url: string;
        };
        /** ReportCreate */
        ReportCreate: {
            /**
             * Locale
             * @default en
             * @enum {string}
             */
            locale: "en" | "ar";
            /** Mission Id */
            mission_id?: string | null;
            /** Period From */
            period_from?: string | null;
            /** Period To */
            period_to?: string | null;
            /**
             * Report Type
             * @enum {string}
             */
            report_type: "SITUATION_REPORT" | "DAMAGE_AND_COST" | "CASUALTY_SUMMARY" | "MISSION_AFTER_ACTION" | "FULL_INCIDENT";
            /** Scope Zone Id */
            scope_zone_id?: string | null;
            /** Title */
            title: string;
        };
        /** ReportDetail */
        ReportDetail: {
            /** Approved At */
            approved_at: string | null;
            /** Commentary */
            commentary: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Disclaimer */
            disclaimer: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Pdf Ready */
            pdf_ready: boolean;
            /** Period From */
            period_from: string | null;
            /** Period To */
            period_to: string | null;
            /**
             * Report Type
             * @enum {string}
             */
            report_type: "SITUATION_REPORT" | "DAMAGE_AND_COST" | "CASUALTY_SUMMARY" | "MISSION_AFTER_ACTION" | "FULL_INCIDENT";
            /** Review Note */
            review_note: string | null;
            /** Revision */
            revision: string;
            /** Scope Zone Id */
            scope_zone_id: string | null;
            /** Shares */
            shares: string[];
            /** Stats Snapshot */
            stats_snapshot: {
                [key: string]: components["schemas"]["JsonValue"];
            };
            /**
             * Status
             * @enum {string}
             */
            status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "PUBLISHED";
            /** Title */
            title: string;
        };
        /** ReportDownload */
        ReportDownload: {
            /** Download Url */
            download_url: string;
            /**
             * Expires In
             * @default 60
             */
            expires_in: number;
        };
        /** ReportEdit */
        ReportEdit: {
            /** Commentary */
            commentary?: string | null;
            /** Title */
            title?: string | null;
        };
        /** ReportSummary */
        ReportSummary: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Pdf Ready */
            pdf_ready: boolean;
            /**
             * Report Type
             * @enum {string}
             */
            report_type: "SITUATION_REPORT" | "DAMAGE_AND_COST" | "CASUALTY_SUMMARY" | "MISSION_AFTER_ACTION" | "FULL_INCIDENT";
            /**
             * Status
             * @enum {string}
             */
            status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "PUBLISHED";
            /** Title */
            title: string;
        };
        /** Request */
        Request: {
            /**
             * Algorithm
             * @default ASTAR
             * @enum {string}
             */
            algorithm: "ASTAR" | "DIJKSTRA";
            destination?: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /** Destination Case Id */
            destination_case_id?: string | null;
            /** Destination Facility Id */
            destination_facility_id?: string | null;
            /** Mission Id */
            mission_id?: string | null;
            origin: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Vehicle Id */
            vehicle_id?: string | null;
        };
        /** ResetConfirmIn */
        ResetConfirmIn: {
            /** New Password */
            new_password: string;
            /** Token */
            token: string;
        };
        /** ResetRequestIn */
        ResetRequestIn: {
            /** Email */
            email: string;
        };
        /** Response */
        Response: {
            /** Note */
            note?: string | null;
            /**
             * Response
             * @enum {string}
             */
            response: "ACCEPTED" | "DECLINED";
        };
        /** Return */
        Return: {
            /** Review Note */
            review_note: string;
        };
        /** ReviewResult */
        ReviewResult: {
            assessment: components["schemas"]["Assessment"];
            estimate?: components["schemas"]["Cost"] | null;
        };
        /** RevokeAccess */
        RevokeAccess: {
            /** Reason */
            reason: string;
            /** Version */
            version: number;
        };
        /** RevokeReceipt */
        RevokeReceipt: {
            /**
             * Closed At
             * Format: date-time
             */
            closed_at: string;
            /** Expires At */
            expires_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Open Mission Count
             * @description Unfinished missions still assigned to the person or their team.
             */
            open_mission_count: number;
            /**
             * State
             * @enum {string}
             */
            state: "PENDING" | "ACTIVE" | "DECLINED" | "REVOKED" | "EXPIRED";
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
            /** Version */
            version: number;
        };
        /** RoleOut */
        RoleOut: {
            /** Code */
            code: string;
            /** Name */
            name: string;
            /** Permissions */
            permissions: string[];
            /**
             * Scope
             * @enum {string}
             */
            scope: "PLATFORM" | "AGENCY";
        };
        /** RolesOut */
        RolesOut: {
            /** Permissions */
            permissions: components["schemas"]["PermissionOut"][];
            /** Roles */
            roles: components["schemas"]["RoleOut"][];
        };
        /** RosterEntry */
        RosterEntry: {
            /** Accepted At */
            accepted_at: string | null;
            /** Closed At */
            closed_at: string | null;
            /**
             * Closed Reason
             * @description What a manager wrote, or participation_ended or account_changed.
             */
            closed_reason: string | null;
            /**
             * Expires At
             * @description When the offer or the access ends; null for access without an end.
             */
            expires_at: string | null;
            /** Full Name */
            full_name: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Invited At
             * Format: date-time
             */
            invited_at: string;
            /**
             * Role Code
             * @enum {string}
             */
            role_code: "ANALYST" | "FIELD_RESPONDER";
            /**
             * State
             * @enum {string}
             */
            state: "PENDING" | "ACTIVE" | "DECLINED" | "REVOKED" | "EXPIRED";
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
            /** Version */
            version: number;
        };
        /** Rule */
        Rule: {
            /** Closes Roads */
            closes_roads: boolean;
            /** Code */
            code: string;
            /** Danger Buffer M */
            danger_buffer_m: number;
            /** Description */
            description: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Active */
            is_active: boolean;
            /** Max Distance M */
            max_distance_m: number;
            /** Name */
            name: string;
            /**
             * Primary Hazard Type
             * @enum {string}
             */
            primary_hazard_type: "FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL";
            /** Resulting Severity */
            resulting_severity: number;
            /**
             * Secondary Kind
             * @enum {string}
             */
            secondary_kind: "ASSET" | "HAZARD" | "ROAD";
            /** Secondary Types */
            secondary_types: string[];
            /** Warning Template */
            warning_template: string;
        };
        /** RuleInput */
        RuleInput: {
            /** Closes Roads */
            closes_roads: boolean;
            /** Code */
            code: string;
            /** Danger Buffer M */
            danger_buffer_m: number;
            /** Description */
            description: string;
            /** Max Distance M */
            max_distance_m: number;
            /** Name */
            name: string;
            /**
             * Primary Hazard Type
             * @enum {string}
             */
            primary_hazard_type: "FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL";
            /** Resulting Severity */
            resulting_severity: number;
            /**
             * Secondary Kind
             * @enum {string}
             */
            secondary_kind: "ASSET" | "HAZARD" | "ROAD";
            /** Secondary Types */
            secondary_types: string[];
            /** Warning Template */
            warning_template: string;
        };
        /** RulePatch */
        RulePatch: {
            /** Closes Roads */
            closes_roads?: boolean | null;
            /** Danger Buffer M */
            danger_buffer_m?: number | null;
            /** Description */
            description?: string | null;
            /** Is Active */
            is_active?: boolean | null;
            /** Max Distance M */
            max_distance_m?: number | null;
            /** Name */
            name?: string | null;
            /** Resulting Severity */
            resulting_severity?: number | null;
            /** Secondary Types */
            secondary_types?: string[] | null;
            /** Warning Template */
            warning_template?: string | null;
        };
        /** Sample */
        Sample: {
            /** Accuracy M */
            accuracy_m: number;
            /** Battery Pct */
            battery_pct?: number | null;
            geom: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Heading Deg */
            heading_deg?: number | null;
            /** Id */
            id: number;
            /** Mission Id */
            mission_id?: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Speed Mps */
            speed_mps?: number | null;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** Save */
        Save: {
            /**
             * Algorithm
             * @default ASTAR
             * @enum {string}
             */
            algorithm: "ASTAR" | "DIJKSTRA";
            destination?: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /** Destination Case Id */
            destination_case_id?: string | null;
            /** Destination Facility Id */
            destination_facility_id?: string | null;
            /** Mission Id */
            mission_id?: string | null;
            origin: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Rank */
            rank: number;
            /** Segment Ids */
            segment_ids: number[];
            /** Vehicle Id */
            vehicle_id?: string | null;
        };
        /** Segment */
        Segment: {
            /** Condition */
            condition: ("CLEAR" | "DAMAGED" | "DEBRIS" | "FLOODED" | "BLOCKED" | "UNKNOWN") | "HAZARD_CLOSED";
            /** Coordinates */
            coordinates: [
                number,
                number
            ][];
            /** Cost */
            cost: number;
            /** Distance M */
            distance_m: number | null;
            /** Id */
            id: number;
            /** Length M */
            length_m: number;
            /** Name */
            name: string | null;
            /** Reverse Cost */
            reverse_cost: number;
            /**
             * Road Class
             * @enum {string}
             */
            road_class: "PRIMARY" | "SECONDARY" | "RESIDENTIAL" | "SERVICE" | "PATH";
            /** Water Depth Cm */
            water_depth_cm: number | null;
        };
        /** Send */
        Send: {
            /** Phone */
            phone: string;
            /**
             * Preferred Language
             * @default ar
             * @enum {string}
             */
            preferred_language: "ar" | "en";
        };
        /** Session */
        Session: {
            /** Access Token */
            access_token: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
        };
        /**
         * SessionOut
         * @description A new session. Tokens appear only for the mobile app.
         */
        SessionOut: {
            /**
             * Access Expires At
             * Format: date-time
             */
            access_expires_at: string;
            /** Access Token */
            access_token?: string | null;
            /**
             * Client Type
             * @enum {string}
             */
            client_type: "WEB" | "MOBILE";
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /** Idle Expires At */
            idle_expires_at?: string | null;
            /** Refresh Token */
            refresh_token?: string | null;
        };
        /** SetPower */
        SetPower: {
            /** Note */
            note?: string | null;
            /**
             * Power State
             * @enum {string}
             */
            power_state: "UNKNOWN" | "ENERGIZED" | "DE_ENERGIZED";
        };
        /** SetTriage */
        SetTriage: {
            /** Note */
            note?: string | null;
            /** People Count */
            people_count?: number | null;
            /**
             * Triage
             * @enum {string}
             */
            triage: "IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT";
        };
        /** Share */
        Share: {
            /** Agency Ids */
            agency_ids: string[];
        };
        /** SignPartsRequest */
        SignPartsRequest: {
            /** Part Numbers */
            part_numbers: number[];
            /** Upload Generation */
            upload_generation: number;
        };
        /** SignedPart */
        SignedPart: {
            /** Part Number */
            part_number: number;
            /** Put Url */
            put_url: string;
        };
        /** SignedParts */
        SignedParts: {
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * File Id
             * Format: uuid
             */
            file_id: string;
            /** Parts */
            parts: components["schemas"]["SignedPart"][];
            /** Upload Generation */
            upload_generation: number;
        };
        /** Similar */
        Similar: {
            /** Building Id */
            building_id?: string | null;
            /** Image Id */
            image_id?: string | null;
            /**
             * Limit
             * @default 5
             */
            limit: number;
        };
        /**
         * Standing
         * @description Whether a citizen account may send requests.
         */
        Standing: {
            /** Blocked At */
            blocked_at: string | null;
            /**
             * Citizen Id
             * Format: uuid
             */
            citizen_id: string;
            /** Is Blocked */
            is_blocked: boolean;
        };
        /** Status */
        Status: {
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * Intent Id
             * Format: uuid
             */
            intent_id: string;
            /** Reject Code */
            reject_code: string | null;
            /** Result Id */
            result_id: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "UPLOADED" | "VERIFYING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
        };
        /** StatusChange */
        StatusChange: {
            /** Note */
            note?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
        };
        /** Step */
        Step: {
            at: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Length M */
            length_m: number;
            /** Street */
            street: string | null;
            /**
             * Turn
             * @enum {string}
             */
            turn: "DEPART" | "CONTINUE" | "SLIGHT_LEFT" | "LEFT" | "SHARP_LEFT" | "SLIGHT_RIGHT" | "RIGHT" | "SHARP_RIGHT" | "UTURN";
        };
        /** StepAccepted */
        StepAccepted: {
            /** Attempt */
            attempt: number;
            /** Status Url */
            status_url: string;
            /**
             * Step Id
             * Format: uuid
             */
            step_id: string;
        };
        /** StepRetryRequest */
        StepRetryRequest: {
            /** Attempt */
            attempt: number;
        };
        /** SuspendedOut */
        SuspendedOut: {
            /** Sessions Ended */
            sessions_ended: number;
            user: components["schemas"]["UserOut"];
        };
        /** Team */
        Team: {
            /**
             * Agency Id
             * Format: uuid
             */
            agency_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            home_base: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "DEPLOYED" | "OFF_DUTY";
            /**
             * Team Type
             * @enum {string}
             */
            team_type: "AMBULANCE_UNIT" | "FIRE_ENGINE" | "RESCUE_SQUAD" | "POLICE_PATROL" | "DRONE_CREW" | "COMMAND_UNIT";
        };
        /** TeamCreate */
        TeamCreate: {
            /**
             * Agency Id
             * @description Required for the platform admin, who has no agency; else your own.
             */
            agency_id?: string | null;
            home_base?: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /** Name */
            name: string;
            /**
             * Team Type
             * @enum {string}
             */
            team_type: "AMBULANCE_UNIT" | "FIRE_ENGINE" | "RESCUE_SQUAD" | "POLICE_PATROL" | "DRONE_CREW" | "COMMAND_UNIT";
        };
        /** TeamEdit */
        TeamEdit: {
            home_base?: components["schemas"]["rescuevision_api__core__inputs__Point"] | null;
            /** Name */
            name?: string | null;
            /** Status */
            status?: ("AVAILABLE" | "DEPLOYED" | "OFF_DUTY") | null;
            /** Team Type */
            team_type?: ("AMBULANCE_UNIT" | "FIRE_ENGINE" | "RESCUE_SQUAD" | "POLICE_PATROL" | "DRONE_CREW" | "COMMAND_UNIT") | null;
        };
        /** Track */
        Track: {
            /** Age Seconds */
            age_seconds: number;
            /** Detection Count */
            detection_count: number;
            /**
             * First Seen At
             * Format: date-time
             */
            first_seen_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Outdated */
            is_outdated: boolean;
            last_position: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Last Position Error M */
            last_position_error_m: number | null;
            /**
             * Last Seen At
             * Format: date-time
             */
            last_seen_at: string;
            /** Max Confidence */
            max_confidence: number | null;
            /**
             * Movement State
             * @enum {string}
             */
            movement_state: "MOVING" | "STATIONARY" | "UNKNOWN";
        };
        /** TrackDetail */
        TrackDetail: {
            /** Age Seconds */
            age_seconds: number;
            /** Detection Count */
            detection_count: number;
            /** Detection Ids */
            detection_ids: number[];
            /**
             * First Seen At
             * Format: date-time
             */
            first_seen_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Outdated */
            is_outdated: boolean;
            last_position: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Last Position Error M */
            last_position_error_m: number | null;
            /**
             * Last Seen At
             * Format: date-time
             */
            last_seen_at: string;
            /** Max Confidence */
            max_confidence: number | null;
            /**
             * Movement State
             * @enum {string}
             */
            movement_state: "MOVING" | "STATIONARY" | "UNKNOWN";
            /** Nearby Request Ids */
            nearby_request_ids: string[];
            /** Path */
            path: components["schemas"]["rescuevision_api__core__inputs__Point"][];
        };
        /** Transition */
        "Transition-Input": {
            /**
             * Status
             * @enum {string}
             */
            status: "CONTAINED" | "CLOSED";
        };
        /** Transition */
        "Transition-Output": {
            /**
             * Alert Id
             * Format: uuid
             */
            alert_id: string;
            /**
             * Reopened
             * @default 0
             */
            reopened: number;
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED" | "FALSE_ALARM";
        };
        /** Triaged */
        Triaged: {
            /** Incident Id */
            incident_id: string | null;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED";
        };
        /** Unblock */
        Unblock: {
            /** Reason */
            reason?: string | null;
        };
        /** UnitRate */
        "UnitRate-Input": {
            /**
             * Construction
             * @enum {string}
             */
            construction: "REINFORCED_CONCRETE" | "MASONRY" | "STEEL" | "WOOD" | "UNKNOWN";
            /** Cost Per M2 High */
            cost_per_m2_high: number | string;
            /** Cost Per M2 Low */
            cost_per_m2_low: number | string;
            /**
             * Occupancy
             * @enum {string}
             */
            occupancy: "RESIDENTIAL" | "COMMERCIAL" | "HOSPITAL" | "SCHOOL" | "GOVERNMENT" | "INDUSTRIAL" | "RELIGIOUS" | "UNKNOWN";
        };
        /** UnitRate */
        "UnitRate-Output": {
            /**
             * Construction
             * @enum {string}
             */
            construction: "REINFORCED_CONCRETE" | "MASONRY" | "STEEL" | "WOOD" | "UNKNOWN";
            /** Cost Per M2 High */
            cost_per_m2_high: string;
            /** Cost Per M2 Low */
            cost_per_m2_low: string;
            /**
             * Occupancy
             * @enum {string}
             */
            occupancy: "RESIDENTIAL" | "COMMERCIAL" | "HOSPITAL" | "SCHOOL" | "GOVERNMENT" | "INDUSTRIAL" | "RELIGIOUS" | "UNKNOWN";
        };
        /** Unmatched */
        Unmatched: {
            /**
             * Citizen Id
             * Format: uuid
             */
            citizen_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Description */
            description: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Accuracy M */
            location_accuracy_m: number | null;
            /** People Count */
            people_count: number | null;
            /** Rejection Reason */
            rejection_reason: string | null;
            /**
             * Request Type
             * @enum {string}
             */
            request_type: "TRAPPED" | "INJURED" | "MEDICAL" | "FIRE" | "HAZARD" | "MISSING_PERSON" | "OTHER";
            /**
             * Status
             * @enum {string}
             */
            status: "RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED";
        };
        /** UpdateProfile */
        UpdateProfile: {
            /** Name */
            name?: string | null;
            /** Region */
            region?: string | null;
            /** Repair Ratios */
            repair_ratios?: components["schemas"]["Repair-Input"][];
            /** Source */
            source?: string | null;
            /** Unit Rates */
            unit_rates?: components["schemas"]["UnitRate-Input"][];
            /** Valid From */
            valid_from?: string | null;
        };
        /** Upload */
        Upload: {
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * Intent Id
             * Format: uuid
             */
            intent_id: string;
            /** Part Size */
            part_size: number | null;
            /** Put Urls */
            put_urls: string[];
        };
        /** UserOut */
        UserOut: {
            /** Agency Id */
            agency_id: string | null;
            /** Badge Number */
            badge_number: string | null;
            /**
             * Contact Hidden
             * @description True when e-mail, phone and last sign-in are withheld: only the user, whoever manages them and the platform admin see them.
             */
            contact_hidden: boolean;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Email */
            email: string | null;
            /** Full Name */
            full_name: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Job Title */
            job_title: string | null;
            /** Last Login At */
            last_login_at: string | null;
            /** Phone */
            phone: string | null;
            /** Role Code */
            role_code: string;
            /**
             * Status
             * @enum {string}
             */
            status: "INVITED" | "ACTIVE" | "SUSPENDED";
        };
        /**
         * UserUpdateIn
         * @description Send only what changes; null clears the phone, job title or badge number.
         */
        UserUpdateIn: {
            /** Badge Number */
            badge_number?: string | null;
            /** Full Name */
            full_name?: string | null;
            /** Job Title */
            job_title?: string | null;
            /** Phone */
            phone?: string | null;
            /** Role Code */
            role_code?: string | null;
        };
        /** Vehicle */
        Vehicle: {
            /**
             * Agency Id
             * Format: uuid
             */
            agency_id: string;
            /** Call Sign */
            call_sign: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Max Water Depth Cm */
            max_water_depth_cm: number | null;
            /** Plate Number */
            plate_number: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "IN_USE" | "OUT_OF_SERVICE";
            /** Team Id */
            team_id: string | null;
            /**
             * Vehicle Type
             * @enum {string}
             */
            vehicle_type: "AMBULANCE" | "FIRE_TRUCK" | "PATROL_CAR" | "OFFROAD_4X4" | "BOAT" | "DRONE";
        };
        /** VehicleCreate */
        VehicleCreate: {
            /**
             * Agency Id
             * @description Required for the platform admin, who has no agency; else your own.
             */
            agency_id?: string | null;
            /** Call Sign */
            call_sign: string;
            /** Max Water Depth Cm */
            max_water_depth_cm?: number | null;
            /** Plate Number */
            plate_number?: string | null;
            /** Team Id */
            team_id?: string | null;
            /**
             * Vehicle Type
             * @enum {string}
             */
            vehicle_type: "AMBULANCE" | "FIRE_TRUCK" | "PATROL_CAR" | "OFFROAD_4X4" | "BOAT" | "DRONE";
        };
        /** VehicleEdit */
        VehicleEdit: {
            /** Call Sign */
            call_sign?: string | null;
            /** Max Water Depth Cm */
            max_water_depth_cm?: number | null;
            /** Plate Number */
            plate_number?: string | null;
            /** Status */
            status?: ("AVAILABLE" | "IN_USE" | "OUT_OF_SERVICE") | null;
            /** Team Id */
            team_id?: string | null;
            /** Vehicle Type */
            vehicle_type?: ("AMBULANCE" | "FIRE_TRUCK" | "PATROL_CAR" | "OFFROAD_4X4" | "BOAT" | "DRONE") | null;
        };
        /** VerifyIn */
        VerifyIn: {
            /** Challenge Token */
            challenge_token: string;
            /** Code */
            code: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "TOTP" | "RECOVERY";
        };
        /** Widget */
        Widget: {
            /** Column */
            column: number;
            /**
             * Key
             * @enum {string}
             */
            key: "agencies" | "teams" | "my_missions" | "assessments" | "dispatch" | "audit_log" | "users" | "incident_map";
            /** Row */
            row: number;
        };
        /** ZoneCreate */
        ZoneCreate: {
            /** Geom */
            geom: components["schemas"]["ZonePoint"] | components["schemas"]["ZonePolygon"];
            /** Name */
            name: string;
            /**
             * Zone Type
             * @enum {string}
             */
            zone_type: "SECTOR" | "STAGING_AREA" | "SAFE_ZONE" | "EVACUATION_POINT" | "NO_ENTRY";
        };
        /** ZoneEdit */
        ZoneEdit: {
            /** Geom */
            geom?: components["schemas"]["ZonePoint"] | components["schemas"]["ZonePolygon"] | null;
            /** Name */
            name?: string | null;
            /** Zone Type */
            zone_type?: ("SECTOR" | "STAGING_AREA" | "SAFE_ZONE" | "EVACUATION_POINT" | "NO_ENTRY") | null;
        };
        /** ZonePoint */
        ZonePoint: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ];
            /**
             * Type
             * @constant
             */
            type: "Point";
        };
        /** ZonePolygon */
        ZonePolygon: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ][][];
            /**
             * Type
             * @constant
             */
            type: "Polygon";
        };
        /** Point */
        rescuevision_api__core__inputs__Point: {
            /** Lat */
            lat: number;
            /** Lon */
            lon: number;
        };
        /** Page[Alert] */
        rescuevision_api__core__pagination__Page_Alert___1: {
            /** Items */
            items: components["schemas"]["rescuevision_api__hazards__schemas__Alert"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Alert] */
        rescuevision_api__core__pagination__Page_Alert___2: {
            /** Items */
            items: components["schemas"]["rescuevision_api__incidents__field_models__Alert"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Summary] */
        rescuevision_api__core__pagination__Page_Summary___1: {
            /** Items */
            items: components["schemas"]["rescuevision_api__incidents__schemas__Summary"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Page[Summary] */
        rescuevision_api__core__pagination__Page_Summary___2: {
            /** Items */
            items: components["schemas"]["rescuevision_api__routing__schemas__Summary"][];
            /**
             * Next Cursor
             * @description Pass as ?cursor= for the next page; null on the last.
             */
            next_cursor: string | null;
        };
        /** Accepted */
        rescuevision_api__core__upload_models__Accepted: {
            /**
             * Intent Id
             * Format: uuid
             */
            intent_id: string;
            /** Status Url */
            status_url: string;
        };
        /** Alert */
        rescuevision_api__hazards__schemas__Alert: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Rule Code */
            rule_code: string;
            /** Severity */
            severity: number;
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED" | "FALSE_ALARM";
            /** Title */
            title: string;
            /**
             * Triggered At
             * Format: date-time
             */
            triggered_at: string;
        };
        /** Detail */
        rescuevision_api__hazards__schemas__Detail: {
            /** Alert Ids */
            alert_ids: string[];
            /** Expires At */
            expires_at: string | null;
            /** Geom */
            geom: components["schemas"]["rescuevision_api__hazards__schemas__Point"] | components["schemas"]["Polygon"] | components["schemas"]["MultiPolygonIn"];
            /**
             * Hazard Type
             * @enum {string}
             */
            hazard_type: "FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Location Error M */
            location_error_m: number | null;
            /**
             * Media Ids
             * @description Photos: open one through /media/{media_id}/download-url.
             */
            media_ids: string[];
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /**
             * Origin
             * @enum {string}
             */
            origin: "AI_DETECTED" | "RESPONDER_REPORTED" | "CITIZEN_REPORTED";
            /** Severity */
            severity: number;
            /**
             * Status
             * @enum {string}
             */
            status: "SUSPECTED" | "CONFIRMED" | "MITIGATED" | "EXPIRED";
        };
        /** Edit */
        rescuevision_api__hazards__schemas__Edit: {
            /** Geom */
            geom?: components["schemas"]["rescuevision_api__hazards__schemas__Point"] | components["schemas"]["Line"] | components["schemas"]["Polygon"] | null;
            /** Operator */
            operator?: string | null;
            /** Voltage Kv */
            voltage_kv?: number | null;
        };
        /** Point */
        rescuevision_api__hazards__schemas__Point: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ];
            /**
             * Type
             * @constant
             */
            type: "Point";
        };
        /** Reported */
        rescuevision_api__hazards__schemas__Reported: {
            /**
             * Hazard Id
             * Format: uuid
             */
            hazard_id: string;
        };
        /** Resolution */
        rescuevision_api__hazards__schemas__Resolution: {
            /**
             * False Alarm
             * @default false
             */
            false_alarm: boolean;
            /** Resolution Note */
            resolution_note: string;
        };
        /** Zone */
        rescuevision_api__hazards__schemas__Zone: {
            /** Coordinates */
            coordinates: [
                number,
                number
            ][][][];
            /**
             * Type
             * @constant
             */
            type: "MultiPolygon";
        };
        /** AgencyOut */
        rescuevision_api__identity__router__AgencyOut: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
        };
        /** AgencyOut */
        rescuevision_api__identity__router__admin__AgencyOut: {
            /**
             * Agency Type
             * @enum {string}
             */
            agency_type: "GOVERNMENT" | "POLICE" | "EMS" | "FIRE";
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Active */
            is_active: boolean;
            /**
             * Jurisdiction
             * @description GeoJSON MultiPolygon (WGS 84), or null when none is set.
             */
            jurisdiction: {
                [key: string]: unknown;
            } | null;
            /** Name */
            name: string;
            /** Parent Agency Id */
            parent_agency_id: string | null;
            /** Phone */
            phone: string | null;
        };
        /** Accepted */
        rescuevision_api__incidents__field_models__Accepted: {
            /** Accepted */
            accepted: number;
        };
        /** Alert */
        rescuevision_api__incidents__field_models__Alert: {
            /** Acknowledged At */
            acknowledged_at: string | null;
            /** Acknowledged By */
            acknowledged_by: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Error M */
            location_error_m: number | null;
            /** Media Id */
            media_id: string | null;
            /** Message */
            message: string | null;
            /** Resolution Note */
            resolution_note: string | null;
            /** Resolved At */
            resolved_at: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "TRIGGERED" | "ACKNOWLEDGED" | "RESOLVED";
            /**
             * Triggered At
             * Format: date-time
             */
            triggered_at: string;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** Receipt */
        rescuevision_api__incidents__field_models__Receipt: {
            /**
             * Sos Id
             * Format: uuid
             */
            sos_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "TRIGGERED" | "ACKNOWLEDGED" | "RESOLVED";
        };
        /** Resolution */
        rescuevision_api__incidents__field_models__Resolution: {
            /** Note */
            note?: string | null;
        };
        /** Detail */
        rescuevision_api__incidents__mission_models__Detail: {
            /** Active Route Id */
            active_route_id: string | null;
            /**
             * Agency Id
             * Format: uuid
             */
            agency_id: string;
            /** Assignments */
            assignments: components["schemas"]["Assignment"][];
            /** Code */
            code: string;
            /** Completed At */
            completed_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Linked Cases */
            linked_cases: number;
            /**
             * Mission Type
             * @enum {string}
             */
            mission_type: "SEARCH_RESCUE" | "MEDICAL_EVACUATION" | "FIRE_SUPPRESSION" | "ROAD_SECURITY" | "DAMAGE_SURVEY" | "DRONE_SURVEY" | "EVACUATION";
            /** Next Cursor */
            next_cursor: string | null;
            /** Priority */
            priority: number;
            /** Started At */
            started_at: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
            /** Target Geom */
            target_geom: components["schemas"]["ZonePoint"] | components["schemas"]["ZonePolygon"] | null;
            /** Target Zone Id */
            target_zone_id: string | null;
            /** Title */
            title: string;
        };
        /** Edit */
        rescuevision_api__incidents__mission_models__Edit: {
            /** Priority */
            priority?: number | null;
            /** Target Geom */
            target_geom?: components["schemas"]["ZonePoint"] | components["schemas"]["ZonePolygon"] | null;
            /** Target Zone Id */
            target_zone_id?: string | null;
            /** Title */
            title?: string | null;
        };
        /** Receipt */
        rescuevision_api__incidents__mission_models__Receipt: {
            /** Assignment Id */
            assignment_id?: string | null;
            /**
             * Mission Id
             * Format: uuid
             */
            mission_id: string;
            /** Response */
            response?: ("ACCEPTED" | "DECLINED") | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
        };
        /** Detail */
        rescuevision_api__incidents__schemas__Detail: {
            /**
             * Access Expires At
             * @description When the reader's own assignment ends; null without an end.
             */
            access_expires_at: string | null;
            /** Agencies */
            agencies: components["schemas"]["Participant"][];
            area: components["schemas"]["MultiPolygonIn"];
            capabilities: components["schemas"]["Capabilities"];
            /** Closed At */
            closed_at: string | null;
            /** Code */
            code: string;
            /**
             * Disaster Type
             * @enum {string}
             */
            disaster_type: "EARTHQUAKE" | "FLOOD" | "FIRE" | "STORM" | "TSUNAMI" | "LANDSLIDE" | "EXPLOSION" | "OTHER";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Historical */
            is_historical: boolean;
            /**
             * Lead Agency Id
             * Format: uuid
             */
            lead_agency_id: string;
            /** Name */
            name: string;
            /** Next Cursor */
            next_cursor: string | null;
            /** Participation Status */
            participation_status: ("ACTIVE" | "INVITED" | "WITHDRAWN") | null;
            /** Severity */
            severity: number;
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "CONTAINED" | "CLOSED";
        };
        /** Summary */
        rescuevision_api__incidents__schemas__Summary: {
            /**
             * Access Expires At
             * @description When the reader's own assignment ends; null without an end.
             */
            access_expires_at: string | null;
            capabilities: components["schemas"]["Capabilities"];
            /** Closed At */
            closed_at: string | null;
            /** Code */
            code: string;
            /**
             * Disaster Type
             * @enum {string}
             */
            disaster_type: "EARTHQUAKE" | "FLOOD" | "FIRE" | "STORM" | "TSUNAMI" | "LANDSLIDE" | "EXPLOSION" | "OTHER";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Historical */
            is_historical: boolean;
            /**
             * Lead Agency Id
             * Format: uuid
             */
            lead_agency_id: string;
            /** Name */
            name: string;
            /** Participation Status */
            participation_status: ("ACTIVE" | "INVITED" | "WITHDRAWN") | null;
            /** Severity */
            severity: number;
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "CONTAINED" | "CLOSED";
        };
        /** Zone */
        rescuevision_api__incidents__schemas__Zone: {
            /** Geom */
            geom: components["schemas"]["ZonePoint"] | components["schemas"]["ZonePolygon"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Incident Id
             * Format: uuid
             */
            incident_id: string;
            /** Name */
            name: string;
            /**
             * Zone Type
             * @enum {string}
             */
            zone_type: "SECTOR" | "STAGING_AREA" | "SAFE_ZONE" | "EVACUATION_POINT" | "NO_ENTRY";
        };
        /** Accepted */
        rescuevision_api__roads__schemas__Accepted: {
            /**
             * Job Id
             * Format: uuid
             */
            job_id: string;
            /** Status Url */
            status_url: string;
        };
        /** Detail */
        rescuevision_api__roads__schemas__Detail: {
            /** Closing Alerts */
            closing_alerts: string[];
            /** Condition */
            condition: ("CLEAR" | "DAMAGED" | "DEBRIS" | "FLOODED" | "BLOCKED" | "UNKNOWN") | "HAZARD_CLOSED";
            /** Coordinates */
            coordinates: [
                number,
                number
            ][];
            /** Cost */
            cost: number;
            /** Distance M */
            distance_m: number | null;
            /** Id */
            id: number;
            /** Length M */
            length_m: number;
            /** Name */
            name: string | null;
            /** Reverse Cost */
            reverse_cost: number;
            /**
             * Road Class
             * @enum {string}
             */
            road_class: "PRIMARY" | "SECONDARY" | "RESIDENTIAL" | "SERVICE" | "PATH";
            /** Water Depth Cm */
            water_depth_cm: number | null;
        };
        /** Reported */
        rescuevision_api__roads__schemas__Reported: {
            /** Observation Id */
            observation_id: number;
        };
        /** Detail */
        rescuevision_api__routing__schemas__Detail: {
            /** Alert Title */
            alert_title: string | null;
            /**
             * Algorithm
             * @enum {string}
             */
            algorithm: "ASTAR" | "DIJKSTRA";
            /**
             * Computed At
             * Format: date-time
             */
            computed_at: string;
            /** Coordinates */
            coordinates: [
                number,
                number
            ][];
            /** Est Travel S */
            est_travel_s: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Invalidated By Alert Id */
            invalidated_by_alert_id: string | null;
            /** Length M */
            length_m: number;
            /** Mission Id */
            mission_id: string | null;
            /** Rank */
            rank: number;
            /** Segment Ids */
            segment_ids: number[];
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "INVALIDATED" | "SUPERSEDED";
            /**
             * Steps
             * @default []
             */
            steps: components["schemas"]["Step"][];
            /** Unverified */
            unverified: number[];
            /** Vehicle Type */
            vehicle_type: string;
        };
        /** Summary */
        rescuevision_api__routing__schemas__Summary: {
            /**
             * Algorithm
             * @enum {string}
             */
            algorithm: "ASTAR" | "DIJKSTRA";
            /**
             * Computed At
             * Format: date-time
             */
            computed_at: string;
            /** Est Travel S */
            est_travel_s: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Invalidated By Alert Id */
            invalidated_by_alert_id: string | null;
            /** Length M */
            length_m: number;
            /** Mission Id */
            mission_id: string | null;
            /** Rank */
            rank: number;
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "INVALIDATED" | "SUPERSEDED";
            /** Vehicle Type */
            vehicle_type: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    create_agency_api_v1_admin_agencies_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AgencyCreateIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__identity__router__admin__AgencyOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    register_model_api_v1_admin_ai_models_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Register"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Model"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    change_model_api_v1_admin_ai_models__model_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Evidence"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Model"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    activate_model_api_v1_admin_ai_models__model_id__activate_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Revision"?: string | null;
            };
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Model"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_audit_log_api_v1_admin_audit_log_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                entity_table?: string | null;
                entity_id?: string | null;
                actor_user_id?: string | null;
                action?: string | null;
                since?: string | null;
                until?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_AuditEntryOut_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    unmatched_requests_api_v1_admin_citizen_requests_unmatched_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                request_type?: ("TRAPPED" | "INJURED" | "MEDICAL" | "FIRE" | "HAZARD" | "MISSING_PERSON" | "OTHER") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Unmatched_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    triage_request_api_v1_admin_citizen_requests__request_id__triage_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssignIncident"] | components["schemas"]["RejectUnmatched"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Triaged"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    block_citizen_api_v1_admin_citizens__citizen_id__block_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                citizen_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Reject"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Standing"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    citizen_history_api_v1_admin_citizens__citizen_id__requests_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                citizen_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_HelpRequest_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    unblock_citizen_api_v1_admin_citizens__citizen_id__unblock_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                citizen_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Unblock"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Standing"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_hazard_rule_api_v1_admin_hazard_rules_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RuleInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Rule"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_hazard_rule_api_v1_admin_hazard_rules__rule_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                rule_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RulePatch"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Rule"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_agencies_api_v1_agencies_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                agency_type?: ("GOVERNMENT" | "POLICE" | "EMS" | "FIRE") | null;
                is_active?: boolean | null;
                sort?: "name" | "-created_at";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_AgencySummaryOut_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_agency_api_v1_agencies__agency_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                agency_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__identity__router__admin__AgencyOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    update_agency_api_v1_agencies__agency_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                agency_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AgencyUpdateIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__identity__router__admin__AgencyOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    model_list_api_v1_ai_models_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                task?: ("BUILDING_SEGMENTATION" | "DAMAGE_CLASSIFICATION" | "CHANGE_DETECTION" | "PERSON_DETECTION" | "PERSON_TRACKING" | "ROAD_CONDITION" | "HAZARD_SEGMENTATION" | "FIRE_SMOKE_DETECTION" | "IMAGE_EMBEDDING") | null;
                is_active?: boolean | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Model_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    active_alerts_api_v1_alerts_active_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_ActiveAlert_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    accept_invitation_api_v1_auth_invitations_accept_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AcceptInvitationIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    login_api_v1_auth_login_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionOut"] | components["schemas"]["ChallengeOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    logout_api_v1_auth_logout_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["LogoutIn"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    verify_mfa_api_v1_auth_mfa_verify_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VerifyIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    confirm_password_reset_api_v1_auth_password_reset_confirm_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResetConfirmIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    request_password_reset_api_v1_auth_password_reset_request_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResetRequestIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    refresh_api_v1_auth_refresh_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RefreshIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    logout_citizen_api_v1_citizen_auth_logout_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoggedOut"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    request_code_api_v1_citizen_auth_otp_request_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Send"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Challenge"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    verify_code_api_v1_citizen_auth_otp_verify_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CitizenVerify"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    citizen_profile_api_v1_citizen_me_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CitizenProfile"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    change_language_api_v1_citizen_me_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Preference"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CitizenProfile"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_citizen_upload_api_v1_citizen_media_upload_intents_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HelpPhoto"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Upload"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    citizen_upload_status_api_v1_citizen_media_upload_intents__intent_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                intent_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Status"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    complete_citizen_upload_api_v1_citizen_media_upload_intents__intent_id__complete_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                intent_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Complete"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__upload_models__Accepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_requests_api_v1_citizen_requests_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                status?: ("RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_HelpRequest_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    request_help_api_v1_citizen_requests_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Help"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    request_detail_api_v1_citizen_requests__request_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpRequest"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_cost_profiles_api_v1_cost_profiles_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                region?: string | null;
                currency?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_CostProfile_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_profile_api_v1_cost_profiles_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NewProfile"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProfileDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    cost_profile_api_v1_cost_profiles__profile_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                profile_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProfileDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    update_profile_api_v1_cost_profiles__profile_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                profile_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateProfile"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProfileDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_facilities_api_v1_facilities_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                facility_type?: ("HOSPITAL" | "FIELD_HOSPITAL" | "SHELTER" | "FIRE_STATION" | "POLICE_STATION") | null;
                has_capacity?: boolean | null;
                near?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Facility_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_facility_api_v1_facilities_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateFacility"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Facility"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_facility_api_v1_facilities__facility_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                facility_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EditFacility"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Facility"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_hazard_rules_api_v1_hazard_rules_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                is_active?: boolean | null;
                primary_hazard_type?: ("FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Rule_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_incidents_api_v1_incidents_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                status?: ("ACTIVE" | "CONTAINED" | "CLOSED") | null;
                disaster_type?: ("EARTHQUAKE" | "FLOOD" | "FIRE" | "STORM" | "TSUNAMI" | "LANDSLIDE" | "EXPLOSION" | "OTHER") | null;
                is_historical?: boolean | null;
                participation_status?: ("ACTIVE" | "INVITED" | "WITHDRAWN") | null;
                q?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__pagination__Page_Summary___1"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    declare_api_v1_incidents_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["IncidentCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__schemas__Summary"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    read_api_v1_incidents__incident_id__get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__schemas__Detail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_api_v1_incidents__incident_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["IncidentEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__schemas__Summary"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    invite_api_v1_incidents__incident_id__agencies_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Invite"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Participant"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    withdraw_api_v1_incidents__incident_id__agencies__agency_id__withdraw_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                agency_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Participant"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_alerts_api_v1_incidents__incident_id__alerts_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                status?: ("ACTIVE" | "ACKNOWLEDGED" | "RESOLVED" | "FALSE_ALARM") | null;
                min_severity?: number;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__pagination__Page_Alert___1"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_alert_api_v1_incidents__incident_id__alerts__alert_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                alert_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AlertDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    acknowledge_alert_api_v1_incidents__incident_id__alerts__alert_id__acknowledge_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                alert_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Transition-Output"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    resolve_alert_api_v1_incidents__incident_id__alerts__alert_id__resolve_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                alert_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["rescuevision_api__hazards__schemas__Resolution"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Transition-Output"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_assignment_candidates_api_v1_incidents__incident_id__assignment_candidates_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                q?: string | null;
                role_code?: ("ANALYST" | "FIELD_RESPONDER") | null;
                team_id?: string | null;
                access?: ("NONE" | "PENDING" | "ACTIVE") | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_AssignmentCandidate_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_incident_assignments_api_v1_incidents__incident_id__assignments_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                state?: ("PENDING" | "ACTIVE" | "DECLINED" | "REVOKED" | "EXPIRED") | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_RosterEntry_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    assign_to_incident_api_v1_incidents__incident_id__assignments_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GrantAccess"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccessReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    revoke_incident_assignment_api_v1_incidents__incident_id__assignments__assignment_id__revoke_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                assignment_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RevokeAccess"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RevokeReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_buildings_api_v1_incidents__incident_id__buildings_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                occupancy?: ("RESIDENTIAL" | "COMMERCIAL" | "HOSPITAL" | "SCHOOL" | "GOVERNMENT" | "INDUSTRIAL" | "RELIGIOUS" | "UNKNOWN") | null;
                damage_grade?: ("NO_DAMAGE" | "MINOR" | "MAJOR" | "DESTROYED" | "UNCLASSIFIED") | null;
                review_status?: ("CONFIRMED" | "CORRECTED" | "REJECTED") | "PENDING" | null;
                bbox?: string | null;
                zone_id?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Building_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_building_api_v1_incidents__incident_id__buildings_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BuildingCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Building"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    import_buildings_api_v1_incidents__incident_id__buildings_import_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BuildingImport"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BuildingAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_building_api_v1_incidents__incident_id__buildings__building_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                building_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Building"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_building_api_v1_incidents__incident_id__buildings__building_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                building_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BuildingEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Building"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_assessments_api_v1_incidents__incident_id__buildings__building_id__assessments_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                incident_id: string;
                building_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Assessment_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    propose_grade_api_v1_incidents__incident_id__buildings__building_id__assessments_propose_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                building_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Proposal"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Proposed"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    review_assessment_api_v1_incidents__incident_id__buildings__building_id__assessments__assessment_id__review_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                building_id: string;
                assessment_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssessmentReview"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewResult"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_estimates_api_v1_incidents__incident_id__buildings__building_id__cost_estimates_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                incident_id: string;
                building_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Cost_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    compute_estimate_api_v1_incidents__incident_id__buildings__building_id__cost_estimates_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                building_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Compute"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cost"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    building_imagery_api_v1_incidents__incident_id__buildings__building_id__imagery_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                building_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BuildingImage"][];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_captures_api_v1_incidents__incident_id__capture_sessions_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                phase?: ("PRE_EVENT" | "POST_EVENT") | null;
                source_type?: ("DRONE" | "SATELLITE" | "SIMULATION" | "FIELD_PHONE") | null;
                status?: ("UPLOADING" | "PROCESSING" | "READY" | "FAILED") | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_CaptureSession_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_capture_api_v1_incidents__incident_id__capture_sessions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaptureIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureSession"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    capture_detail_api_v1_incidents__incident_id__capture_sessions__session_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureSummary"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_images_api_v1_incidents__incident_id__capture_sessions__session_id__images_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                spectral_band?: ("RGB" | "THERMAL") | null;
                media_kind?: ("PHOTO" | "VIDEO_FRAME") | null;
                needs_geolocation?: boolean | null;
                include_excluded?: boolean;
            };
            header?: never;
            path: {
                incident_id: string;
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_CaptureImage_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    register_raster_api_v1_incidents__incident_id__capture_sessions__session_id__rasters_register_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                session_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalysisAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_capture_upload_api_v1_incidents__incident_id__capture_sessions__session_id__upload_intents_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Capture"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Upload"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_capture_upload_api_v1_incidents__incident_id__capture_sessions__session_id__upload_intents__intent_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                intent_id: string;
                incident_id: string;
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Status"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    complete_capture_upload_api_v1_incidents__incident_id__capture_sessions__session_id__upload_intents__intent_id__complete_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                session_id: string;
                intent_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Complete"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__upload_models__Accepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_cases_api_v1_incidents__incident_id__cases_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                status?: ("DETECTED" | "VERIFIED" | "ASSIGNED" | "EN_ROUTE" | "ON_SCENE" | "RESCUED" | "TRANSPORTED" | "DECEASED" | "FALSE_ALARM") | null;
                triage?: ("IMMEDIATE" | "DELAYED" | "MINOR" | "EXPECTANT") | "UNTRIAGED" | null;
                source?: ("AI_DETECTION" | "CITIZEN_REQUEST" | "RESPONDER_REPORT") | null;
                assigned_mission_id?: string | null;
                open_only?: boolean;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Case_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    report_case_api_v1_incidents__incident_id__cases_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseReport"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_case_api_v1_incidents__incident_id__cases__case_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_case_api_v1_incidents__incident_id__cases__case_id__patch: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Patch"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    assign_case_api_v1_incidents__incident_id__cases__case_id__assign_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseAssign"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    case_history_api_v1_incidents__incident_id__cases__case_id__events_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                event_type?: ("STATUS" | "TRIAGE" | "NOTE" | "PHOTO" | "LOCATION") | null;
            };
            header?: never;
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Event_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    record_event_api_v1_incidents__incident_id__cases__case_id__events_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NoteEvent"] | components["schemas"]["PhotoEvent"] | components["schemas"]["LocationEvent"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    progress_case_api_v1_incidents__incident_id__cases__case_id__status_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Progress"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    triage_case_api_v1_incidents__incident_id__cases__case_id__triage_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SetTriage"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    verify_case_api_v1_incidents__incident_id__cases__case_id__verify_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                case_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseVerify"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    intake_requests_api_v1_incidents__incident_id__citizen_requests_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                status?: ("RECEIVED" | "VERIFYING" | "VERIFIED" | "DUPLICATE" | "REJECTED" | "CONVERTED") | null;
                request_type?: ("TRAPPED" | "INJURED" | "MEDICAL" | "FIRE" | "HAZARD" | "MISSING_PERSON" | "OTHER") | null;
                bbox?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Intake_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    inspect_request_api_v1_incidents__incident_id__citizen_requests__request_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                request_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    duplicate_request_api_v1_incidents__incident_id__citizen_requests__request_id__duplicate_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Duplicate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Decision"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    reject_request_api_v1_incidents__incident_id__citizen_requests__request_id__reject_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Reject"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Decision"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    verify_request_api_v1_incidents__incident_id__citizen_requests__request_id__verify_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NewCase"] | components["schemas"]["LinkCase"] | components["schemas"]["AsHazard"] | components["schemas"]["AsRoadObservation"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Decision"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    damage_summary_api_v1_incidents__incident_id__damage_summary_get: {
        parameters: {
            query?: {
                zone_id?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DamageSummary"][];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_detections_api_v1_incidents__incident_id__detections_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                visibility?: ("FULL" | "PARTIAL" | "HEAD_ONLY" | "LIMBS_ONLY") | null;
                posture?: ("STANDING" | "SITTING" | "LYING" | "UNKNOWN") | null;
                min_confidence?: number;
                review_status?: ("PENDING" | "CONFIRMED" | "REJECTED") | null;
                track_id?: string | null;
                image_id?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Detection_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_detection_api_v1_incidents__incident_id__detections__detection_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                detection_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DetectionDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    review_detection_api_v1_incidents__incident_id__detections__detection_id__review_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                detection_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DetectionReview"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DetectionDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    incident_events_api_v1_incidents__incident_id__events_get: {
        parameters: {
            query?: {
                since?: number | null;
                after?: number | null;
                limit?: number;
            };
            header?: {
                "last-event-id"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missed events as JSON (with ?since=), or a live event stream. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatchUpOut"];
                    "text/event-stream": string;
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    export_geojson_api_v1_incidents__incident_id__exports_geojson_get: {
        parameters: {
            query: {
                layer: "buildings" | "roads" | "hazards" | "alerts" | "zones" | "cases" | "tracks";
                bbox?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/geo+json": components["schemas"]["FeatureCollection"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_hazards_api_v1_incidents__incident_id__hazards_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                hazard_type?: ("FLOOD_WATER" | "FIRE" | "SMOKE" | "DOWNED_POWER_LINE" | "GAS_LEAK" | "COLLAPSE_RISK" | "DEBRIS" | "SINKHOLE" | "CHEMICAL_SPILL") | null;
                status?: ("SUSPECTED" | "CONFIRMED" | "MITIGATED" | "EXPIRED") | null;
                origin?: ("AI_DETECTED" | "RESPONDER_REPORTED" | "CITIZEN_REPORTED") | null;
                min_severity?: number;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Hazard_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    report_hazard_api_v1_incidents__incident_id__hazards_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Report"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__hazards__schemas__Reported"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    hazard_detail_api_v1_incidents__incident_id__hazards__hazard_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                hazard_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__hazards__schemas__Detail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    change_hazard_api_v1_incidents__incident_id__hazards__hazard_id__status_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                hazard_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Change"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__hazards__schemas__Reported"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    image_detail_api_v1_incidents__incident_id__images__image_id__get: {
        parameters: {
            query?: {
                include_download_url?: boolean;
            };
            header?: never;
            path: {
                incident_id: string;
                image_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImageDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    exclude_image_api_v1_incidents__incident_id__images__image_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                image_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureImage"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    correct_location_api_v1_incidents__incident_id__images__image_id__location_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                image_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Correction"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureImage"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_imports_upload_api_v1_incidents__incident_id__import_upload_intents_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Import"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Upload"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_imports_upload_api_v1_incidents__incident_id__import_upload_intents__intent_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                intent_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Status"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    complete_imports_upload_api_v1_incidents__incident_id__import_upload_intents__intent_id__complete_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                intent_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Complete"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__upload_models__Accepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_assets_api_v1_incidents__incident_id__infrastructure_assets_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                asset_type?: ("POWER_LINE" | "TRANSFORMER" | "SUBSTATION" | "GAS_PIPELINE" | "FUEL_STATION") | null;
                power_state?: ("UNKNOWN" | "ENERGIZED" | "DE_ENERGIZED") | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Asset_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_asset_api_v1_incidents__incident_id__infrastructure_assets_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssetCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Asset"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_asset_api_v1_incidents__incident_id__infrastructure_assets__asset_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                asset_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["rescuevision_api__hazards__schemas__Edit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Asset"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    set_power_api_v1_incidents__incident_id__infrastructure_assets__asset_id__power_state_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                asset_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SetPower"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Asset"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_ingest_batches_api_v1_incidents__incident_id__ingest_batches_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                state?: ("DRAFT" | "UPLOADING" | "PREFLIGHT" | "READY" | "RUNNING" | "WAITING" | "COMPLETED" | "FAILED" | "CANCELLED") | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_BatchSummary_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_ingest_batch_api_v1_incidents__incident_id__ingest_batches_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BatchCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchSummary"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_ingest_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchSummary"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    update_ingest_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__patch: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BatchEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchSummary"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    analyze_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__analyze_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AnalyzeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalyzeAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_batch_artifacts_api_v1_incidents__incident_id__ingest_batches__batch_id__artifacts_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                kind?: ("ORTHOMOSAIC" | "MESH_3D_TILES" | "PREVIEW" | "DETECTIONS" | "BUILDINGS") | null;
            };
            header?: never;
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_BatchArtifact_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    cancel_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__cancel_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BatchCancelRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchActionReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_batch_files_api_v1_incidents__incident_id__ingest_batches__batch_id__files_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                state?: ("DECLARED" | "UPLOADING" | "UPLOADED" | "VERIFIED" | "SKIPPED" | "REJECTED") | null;
                skip_reason?: ("duplicate_file" | "unsupported_type" | "corrupt_media" | "missing_gps" | "outside_incident_area" | "size_limit_exceeded" | "pixel_limit_exceeded" | "archive_invalid" | "excluded_by_user") | null;
                exceptions_only?: boolean;
            };
            header?: never;
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_BatchFile_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    add_batch_files_api_v1_incidents__incident_id__ingest_batches__batch_id__files_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BatchFilesAdd"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchFilesReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    correct_batch_file_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__patch: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                file_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BatchFileCorrection"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchFileCorrected"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    complete_batch_file_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__complete_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                file_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CompleteFileRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    download_batch_file_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__download_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                batch_id: string;
                file_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileDownload"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_file_parts_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__parts_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                batch_id: string;
                file_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileParts"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    sign_file_parts_api_v1_incidents__incident_id__ingest_batches__batch_id__files__file_id__sign_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                file_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SignPartsRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SignedParts"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    preflight_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__preflight_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PreflightRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PreflightAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_batch_proposals_api_v1_incidents__incident_id__ingest_batches__batch_id__proposals_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                review_state?: ("PENDING" | "CONFIRMED" | "CORRECTED" | "REJECTED") | null;
                kind?: string | null;
            };
            header?: never;
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_BatchProposal_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    review_batch_proposal_api_v1_incidents__incident_id__ingest_batches__batch_id__proposals__proposal_id__review_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                proposal_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProposalReviewRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProposalReviewed"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    resume_batch_api_v1_incidents__incident_id__ingest_batches__batch_id__resume_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BatchResumeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchActionReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_batch_steps_api_v1_incidents__incident_id__ingest_batches__batch_id__steps_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                stage?: ("VERIFY" | "PREFLIGHT" | "ORTHOMOSAIC" | "MESH_3D_TILES" | "PERSON_DETECTION" | "BUILDING_DAMAGE" | "HAZARD_DETECTION") | null;
                state?: ("PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "WAITING_MODEL" | "WAITING_CAPABILITY" | "WAITING_INPUT") | null;
            };
            header?: never;
            path: {
                batch_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_BatchStep_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    retry_batch_step_api_v1_incidents__incident_id__ingest_batches__batch_id__steps__step_id__retry_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                batch_id: string;
                step_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StepRetryRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StepAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    answer_api_v1_incidents__incident_id__invitations_respond_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Answer"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Participant"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_jobs_api_v1_incidents__incident_id__jobs_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                job_type?: ("ANALYZE" | "STITCH" | "EMBED" | "ROUTE" | "REPORT" | "IMPORT_BUILDINGS" | "IMPORT_ROADS" | "REGISTER_RASTER") | null;
                status?: ("QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED") | null;
                session_id?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Job_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    queue_job_api_v1_incidents__incident_id__jobs_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Analyze"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalysisAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_job_api_v1_incidents__incident_id__jobs__job_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    retry_job_api_v1_incidents__incident_id__jobs__job_id__retry_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                job_id: string;
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalysisAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    map_layers_api_v1_incidents__incident_id__layers_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MapInfo"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    map_board_api_v1_incidents__incident_id__map_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/geo+json": components["schemas"]["Board"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_missions_api_v1_incidents__incident_id__missions_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                status?: ("PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED") | null;
                agency_id?: string | null;
                mission_type?: ("SEARCH_RESCUE" | "MEDICAL_EVACUATION" | "FIRE_SUPPRESSION" | "ROAD_SECURITY" | "DAMAGE_SURVEY" | "DRONE_SURVEY" | "EVACUATION") | null;
                priority?: number | null;
                assigned_to_me?: boolean;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Mission_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_mission_api_v1_incidents__incident_id__missions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Create"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mission"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_mission_api_v1_incidents__incident_id__missions__mission_id__get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                incident_id: string;
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__mission_models__Detail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_mission_api_v1_incidents__incident_id__missions__mission_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["rescuevision_api__incidents__mission_models__Edit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mission"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    assign_api_v1_incidents__incident_id__missions__mission_id__assignments_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Assign"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Assignment"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    release_api_v1_incidents__incident_id__missions__mission_id__assignments__assignment_id__release_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                assignment_id: string;
                incident_id: string;
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__mission_models__Receipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    answer_api_v1_incidents__incident_id__missions__mission_id__assignments__assignment_id__respond_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                assignment_id: string;
                incident_id: string;
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Response"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__mission_models__Receipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    history_api_v1_incidents__incident_id__missions__mission_id__history_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                incident_id: string;
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_History_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    change_status_api_v1_incidents__incident_id__missions__mission_id__status_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StatusChange"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__mission_models__Receipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    submit_positions_api_v1_incidents__incident_id__positions_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Batch"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__field_models__Accepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    position_history_api_v1_incidents__incident_id__positions_history_get: {
        parameters: {
            query: {
                cursor?: string | null;
                limit?: number;
                user_id?: string | null;
                mission_id?: string | null;
                from: string;
                to: string;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Sample_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    latest_positions_api_v1_incidents__incident_id__positions_latest_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                mission_id?: string | null;
                stale_only?: boolean;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Latest_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_rasters_api_v1_incidents__incident_id__rasters_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                product_type?: ("ORTHOMOSAIC" | "DSM" | "DTM" | "POINT_CLOUD" | "MESH_3D_TILES" | "DAMAGE_MASK" | "CHANGE_MASK" | "FLOOD_MASK") | null;
                phase?: ("PRE_EVENT" | "POST_EVENT") | null;
                session_id?: string | null;
                bbox?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Raster_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_reports_api_v1_incidents__incident_id__reports_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                report_type?: ("SITUATION_REPORT" | "DAMAGE_AND_COST" | "CASUALTY_SUMMARY" | "MISSION_AFTER_ACTION" | "FULL_INCIDENT") | null;
                status?: ("DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "PUBLISHED") | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_ReportSummary_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    generate_report_api_v1_incidents__incident_id__reports_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReportCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_report_api_v1_incidents__incident_id__reports__report_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_report_api_v1_incidents__incident_id__reports__report_id__patch: {
        parameters: {
            query?: never;
            header?: {
                "X-Report-Revision"?: string | null;
            };
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReportEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    approve_report_api_v1_incidents__incident_id__reports__report_id__approve_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Report-Revision"?: string | null;
            };
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Approval"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    export_report_api_v1_incidents__incident_id__reports__report_id__export_pdf_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Locale"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportAccepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    download_report_api_v1_incidents__incident_id__reports__report_id__pdf_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDownload"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    publish_report_api_v1_incidents__incident_id__reports__report_id__publish_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Report-Revision"?: string | null;
            };
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    return_report_api_v1_incidents__incident_id__reports__report_id__return_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Report-Revision"?: string | null;
            };
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Return"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    share_report_api_v1_incidents__incident_id__reports__report_id__shares_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Report-Revision"?: string | null;
            };
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Share"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    submit_report_api_v1_incidents__incident_id__reports__report_id__submit_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Report-Revision"?: string | null;
            };
            path: {
                incident_id: string;
                report_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_roads_api_v1_incidents__incident_id__roads_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                near?: string | null;
                radius_m?: number;
                condition?: ("CLEAR" | "DAMAGED" | "DEBRIS" | "FLOODED" | "BLOCKED" | "UNKNOWN") | "HAZARD_CLOSED" | null;
                road_class?: ("PRIMARY" | "SECONDARY" | "RESIDENTIAL" | "SERVICE" | "PATH") | null;
                closed_only?: boolean;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Segment_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    import_roads_api_v1_incidents__incident_id__roads_import_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__roads__schemas__Accepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    road_detail_api_v1_incidents__incident_id__roads__segment_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                segment_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__roads__schemas__Detail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    road_history_api_v1_incidents__incident_id__roads__segment_id__observations_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                incident_id: string;
                segment_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Observation_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    report_road_api_v1_incidents__incident_id__roads__segment_id__observations_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
                segment_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ObservationInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__roads__schemas__Reported"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_routes_api_v1_incidents__incident_id__routes_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                mission_id?: string | null;
                status?: ("ACTIVE" | "INVALIDATED" | "SUPERSEDED") | null;
                invalidated_by_alert_id?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__pagination__Page_Summary___2"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    save_route_api_v1_incidents__incident_id__routes_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Save"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__routing__schemas__Detail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    plan_route_api_v1_incidents__incident_id__routes_plan_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Request"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Plan"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_route_api_v1_incidents__incident_id__routes__route_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                route_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__routing__schemas__Detail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    similar_incidents_api_v1_incidents__incident_id__similar_incidents_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Similar"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Match"][];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_sos_api_v1_incidents__incident_id__sos_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                status?: ("TRIGGERED" | "ACKNOWLEDGED" | "RESOLVED") | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__pagination__Page_Alert___2"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    raise_sos_api_v1_incidents__incident_id__sos_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RaiseAlert"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__field_models__Receipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    acknowledge_sos_api_v1_incidents__incident_id__sos__sos_id__acknowledge_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                sos_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__field_models__Receipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    resolve_sos_api_v1_incidents__incident_id__sos__sos_id__resolve_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                sos_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["rescuevision_api__incidents__field_models__Resolution"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__field_models__Receipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    transition_api_v1_incidents__incident_id__status_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Transition-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__schemas__Summary"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_tracks_api_v1_incidents__incident_id__tracks_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: string | null;
                movement_state?: ("MOVING" | "STATIONARY" | "UNKNOWN") | null;
                sort?: "priority" | "last_seen";
                outdated_only?: boolean;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Track_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_track_api_v1_incidents__incident_id__tracks__track_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                track_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TrackDetail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    convert_track_api_v1_incidents__incident_id__tracks__track_id__convert_to_case_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                track_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Convert"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_zones_api_v1_incidents__incident_id__zones_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                zone_type?: ("SECTOR" | "STAGING_AREA" | "SAFE_ZONE" | "EVACUATION_POINT" | "NO_ENTRY") | null;
                bbox?: string | null;
            };
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Zone_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_zone_api_v1_incidents__incident_id__zones_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ZoneCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__schemas__Zone"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    delete_zone_api_v1_incidents__incident_id__zones__zone_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                zone_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__schemas__Zone"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_zone_api_v1_incidents__incident_id__zones__zone_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                incident_id: string;
                zone_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ZoneEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__incidents__schemas__Zone"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    apply_power_states_api_v1_integrations_utility_power_states_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description keyId=<operator>,t=<unix seconds>,v1=<hex HMAC-SHA256 of '<t>.<body>'>. Valid for five minutes, once. */
                "RV-Signature"?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PowerStates"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PowerStatesApplied"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    me_api_v1_me_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MeOut"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    update_me_api_v1_me_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MeUpdateIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MeUpdateOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    my_cases_api_v1_me_cases_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                incident_id?: string | null;
                status?: ("DETECTED" | "VERIFIED" | "ASSIGNED" | "EN_ROUTE" | "ON_SCENE" | "RESCUED" | "TRANSPORTED" | "DECEASED" | "FALSE_ALARM") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Case_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    register_device_api_v1_me_devices_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeviceInput"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceReceipt"];
                };
            };
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    remove_device_api_v1_me_devices__device_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                device_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_my_invitations_api_v1_me_invitations_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_AccountInvitation_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    answer_invitation_api_v1_me_invitations__invitation_id__response_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                invitation_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvitationAnswer"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitationReceipt"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    confirm_mfa_api_v1_me_mfa_confirm_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecoveryOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    enroll_mfa_api_v1_me_mfa_enroll_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EnrollOut"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    my_missions_api_v1_me_missions_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                incident_id?: string | null;
                status?: ("PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Mission_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    assigned_route_api_v1_me_missions__mission_id__route_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                mission_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__routing__schemas__Detail"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_notifications_api_v1_me_notifications_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                unread_only?: boolean;
                kind?: ("HAZARD_ALERT" | "SOS" | "ASSIGNMENT" | "ROUTE_CHANGED" | "CASE_UPDATE" | "INVITATION") | null;
                incident_id?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Notification_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    mark_notifications_read_api_v1_me_notifications_read_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MarkRead"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Marked"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_media_upload_api_v1_media_upload_intents_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Photo"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Upload"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_media_upload_api_v1_media_upload_intents__intent_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                intent_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Status"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    complete_media_upload_api_v1_media_upload_intents__intent_id__complete_post: {
        parameters: {
            query?: never;
            header?: {
                /** @description 1 to 128 printable ASCII characters, new for each command. */
                "Idempotency-Key"?: string | null;
            };
            path: {
                intent_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Complete"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["rescuevision_api__core__upload_models__Accepted"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    download_media_api_v1_media__media_id__download_url_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                media_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MediaDownload"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    shared_reports_api_v1_reports_shared_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                report_type?: ("SITUATION_REPORT" | "DAMAGE_AND_COST" | "CASUALTY_SUMMARY" | "MISSION_AFTER_ACTION" | "FULL_INCIDENT") | null;
                status?: ("DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "PUBLISHED") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_ReportSummary_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_roles_api_v1_roles_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RolesOut"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_teams_api_v1_teams_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                agency_id?: string | null;
                team_type?: ("AMBULANCE_UNIT" | "FIRE_ENGINE" | "RESCUE_SQUAD" | "POLICE_PATROL" | "DRONE_CREW" | "COMMAND_UNIT") | null;
                status?: ("AVAILABLE" | "DEPLOYED" | "OFF_DUTY") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Team_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    create_team_api_v1_teams_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TeamCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Team"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_team_api_v1_teams__team_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TeamEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Team"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_members_api_v1_teams__team_id__members_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                active_only?: boolean;
            };
            header?: never;
            path: {
                team_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Member_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    add_member_api_v1_teams__team_id__members_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AddMember"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Member"];
                };
            };
            /** @description Already on a team */
            409: {
                headers: {
                    /** @description Percent-encoded current team name when visible */
                    "Current-Team"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    change_leader_api_v1_teams__team_id__members__user_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: string;
                user_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EditMember"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Member"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    remove_member_api_v1_teams__team_id__members__user_id__remove_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: string;
                user_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Member"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_users_api_v1_users_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                agency_id?: string | null;
                role_code?: string | null;
                status?: ("INVITED" | "ACTIVE" | "SUSPENDED") | null;
                /** @description true: only users on an active team; false: only users on none. */
                on_team?: boolean | null;
                sort?: "-created_at" | "created_at";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_UserOut_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    invite_user_api_v1_users_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InviteIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitedOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    get_user_api_v1_users__user_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    update_user_api_v1_users__user_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UserUpdateIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    resend_invitation_api_v1_users__user_id__invitation_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitedOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    reactivate_user_api_v1_users__user_id__reactivate_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReactivatedOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    suspend_user_api_v1_users__user_id__suspend_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SuspendedOut"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    list_vehicles_api_v1_vehicles_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                agency_id?: string | null;
                team_id?: string | null;
                vehicle_type?: ("AMBULANCE" | "FIRE_TRUCK" | "PATROL_CAR" | "OFFROAD_4X4" | "BOAT" | "DRONE") | null;
                status?: ("AVAILABLE" | "IN_USE" | "OUT_OF_SERVICE") | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Page_Vehicle_"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    register_vehicle_api_v1_vehicles_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VehicleCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Vehicle"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    edit_vehicle_api_v1_vehicles__vehicle_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                vehicle_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VehicleEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Vehicle"];
                };
            };
            /** @description Problem details (RFC 9457). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    current_preset_api_v1_view_presets_current_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Preset"];
                };
            };
            /** @description Problem details (RFC 9457) for any other failure. Each code and its statuses are listed in contracts/problems.json. */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
}
