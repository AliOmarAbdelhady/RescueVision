# Backend runtime

The [Compose fragment](compose.backend.yaml) runs the API, one worker and authenticated SeaweedFS on an internal network. It publishes no ports. The [core stack](compose.yaml) extends it with Caddy and PostgreSQL. Caddy must join both the private network and an edge network with external access. Only Caddy publishes ports. Keep the database owner login outside the application containers.

## Build and check

Run from the repository root. Use a release image digest in production.

```sh
docker build -t rescuevision/backend:local backend
deploy/tests/backend-image.sh rescuevision/backend:local
deploy/tests/backend-compose.sh
```

For the actual deployment, export RV_BACKEND_IMAGE, RV_SECRET_ROOT, RV_STORAGE_DATA, RV_CONSOLE_ORIGIN and RV_TRUSTED_PROXIES. The proxy list is a JSON array of Caddy's private addresses. Use a dedicated, persistent storage directory writable by UID 10001. Do not use the Docker writable layer for objects. Set RV_S3_BUCKET consistently on Caddy and the backend. See [signed objects](../docs/DEPLOY.md#signed-objects) for build origins.

## Local demo sign-in

Use only on an isolated local stack with demo accounts and local TLS. After building
the local image and setting the usual stack variables, run from the repository root.

```sh
export RV_BACKEND_IMAGE=rescuevision/backend:local
export RV_ENVIRONMENT=development RV_TLS_MODE=local RV_DEV_FIXED_MFA_CODE=111111
docker compose -f deploy/compose.yaml -f deploy/compose.demo.yaml up -d --no-deps --force-recreate api
```

The overlay passes the settings to the API only. Confirm the startup warning
`development_fixed_mfa_code_enabled_local_use_only`. Use the account password, then
`111111` for enrollment or sign-in. The API rejects a fixed code in production or
with public TLS. To disable it, unset `RV_DEV_FIXED_MFA_CODE` and recreate the API
with the base Compose file alone. Never include this overlay on a real server.

## Provision privately

1. Follow [first start](../docs/DEPLOY.md#first-start) for the core stack. With the fragment alone, prepare the migrated PostgreSQL database and non-owner role logins. The database must be reachable from the private network. Do not run the destructive test builder on a persistent database.
2. Decrypt the operator's SOPS files outside the repository into a protected temporary filesystem. Mount only the service's own directory under RV_SECRET_ROOT. Use separate api and worker directories readable by UID 10001. Each currently needs the complete Settings file set because both processes load the same model. Use the lowercase filenames rv_database_url_app, rv_database_url_citizen, rv_database_url_worker, rv_session_token_pepper, rv_cursor_signing_key, rv_otp_pepper, rv_s3_access_key_id and rv_s3_secret_access_key. Each contains just the setting value. Use separate deployment and application credentials.
3. Supply seaweedfs/s3.json under RV_SECRET_ROOT in SeaweedFS identities format. Each identity has a name, credentials with accessKey and secretKey, and actions. Match the application credentials to the runtime identity. Limit runtime actions to the configured bucket. With the fragment alone, provision the bucket separately with an operator identity. Never enable anonymous storage or publish the S3, filer, volume or master ports.
4. Start storage first and confirm the bucket exists. Start the API and worker. Check /readyz and submit a small upload through the edge. The worker check looks for a Procrastinate heartbeat in the last minute on this single-worker deployment. Confirm the job finishes, the object downloads and the event cursor advances before accepting traffic. Verify resource limits on the target machine with the intended maximum upload and model workloads.

## Stop and rollback

Stop intake before draining jobs. Preserve database and object volumes, record the previous digests and restore the prior compatible image if readiness fails. After incompatible migrations, fix forward. Do not use a volume-removing teardown for rollback.
