// Contract SHA256 b482eb514b4eb4322ae294f425f1395bbfe96a12df71090a3c2715fab7dc43ef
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
        /** Utility Unavailable */
        post: operations["utility_unavailable_api_v1_integrations_utility_power_states_post"];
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
        /** Answer */
        Answer: {
            /** Accept */
            accept: boolean;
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
            /** Team Id */
            team_id?: string | null;
            /** User Id */
            user_id?: string | null;
            /** Vehicle Id */
            vehicle_id?: string | null;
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
        /** Complete */
        Complete: {
            /** Multipart Etags */
            multipart_etags?: components["schemas"]["Part"][] | null;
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
        /** EditMember */
        EditMember: {
            /** Is Leader */
            is_leader: boolean;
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
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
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
        /** Import */
        Import: {
            /** Client Sha256 */
            client_sha256?: string | null;
            /**
             * Declared Mime
             * @enum {string}
             */
            declared_mime: "image/tiff" | "application/geo+json";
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
        JsonValue: unknown;
        /** Latest */
        Latest: {
            /** Accuracy M */
            accuracy_m: number;
            /** Age Seconds */
            age_seconds: number;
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
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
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
        /** Member */
        Member: {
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
            /** Unverified */
            unverified: number[];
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
        /** Preset */
        Preset: {
            layout: components["schemas"]["Layout"];
            /** Version */
            version: number;
        };
        /** RaiseAlert */
        RaiseAlert: {
            location: components["schemas"]["rescuevision_api__core__inputs__Point"];
            /** Location Error M */
            location_error_m: number;
            /** Message */
            message?: string | null;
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
        /** RefreshIn */
        RefreshIn: {
            /** Refresh Token */
            refresh_token: string;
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
        /** ValidationError */
        ValidationError: {
            /** Context */
            ctx?: Record<string, never>;
            /** Input */
            input?: unknown;
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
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
            /** Agencies */
            agencies: components["schemas"]["Participant"][];
            area: components["schemas"]["MultiPolygonIn"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
                    "application/json": components["schemas"]["SessionOut"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_alerts_api_v1_incidents__incident_id__alerts_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: components["schemas"]["BBox"] | null;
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_hazards_api_v1_incidents__incident_id__hazards_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: components["schemas"]["BBox"] | null;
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_assets_api_v1_incidents__incident_id__infrastructure_assets_get: {
        parameters: {
            query?: {
                cursor?: string | null;
                limit?: number;
                bbox?: components["schemas"]["BBox"] | null;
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    utility_unavailable_api_v1_integrations_utility_power_states_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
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
        };
    };
}
