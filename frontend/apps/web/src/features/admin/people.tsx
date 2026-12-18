import { useState } from "react";
import { z } from "zod";
import type { components } from "@rescuevision/api";
import { Action, Command, Invalid, type Input } from "@rescuevision/ui";
import { type AdminProps, manages, Results, roleLabel, text, useCommand, value } from "../common";

type Role = components["schemas"]["RoleOut"];
type Person = components["schemas"]["UserOut"];

function roleInput(props: AdminProps, roles: Role[], initial = ""): Input {
  const { t } = props.locale;
  return {
    key: "role_code", label: t("role"), initial, limit: 64, schema: z.string().min(1).max(64),
    choices: roles.map(role => ({ value: role.code, label: roleLabel(t, role.code, role.name) })),
  };
}

// Roles this user may give to someone in the given agency (null: no agency, platform scope).
function assignable(props: AdminProps, roles: Role[] | undefined, agency: string | null) {
  const platform = props.user.role_code === "PLATFORM_ADMIN";
  return (roles ?? []).filter(role => (role.scope === "PLATFORM") === (agency === null) &&
    (platform || role.scope === "AGENCY"));
}

function Profile(props: AdminProps & { person: Person }) {
  const { api, user, locale, person } = props;
  const { t } = locale;
  const roles = api.useRoles();
  const self = person.id === user.id;
  const command = useCommand(props);
  const choices = assignable(props, roles.data, person.agency_id);
  return <Command {...command} label={t("editUser")} inputs={[
    text("full_name", t("full_name"), person.full_name),
    ...(self || !choices.length ? [] : [roleInput(props, choices, person.role_code)]),
  ]} run={async values => {
    const full_name = value(values, "full_name");
    const role_code = self ? undefined : values.role_code;
    await api.edit(person.id, {
      ...(full_name !== person.full_name && { full_name }),
      ...(role_code && role_code !== person.role_code && { role_code }),
    });
    return t("done");
  }} />;
}

function Detail(props: AdminProps & { id: string }) {
  const { api, user, locale, id } = props;
  const { t } = locale;
  const command = useCommand(props);
  const query = api.useUser(id);
  const person = query.data;
  return <Results locale={locale} query={query}>
    {person && <>
      <p>{t(person.status)} · {roleLabel(t, person.role_code)}</p>
      {!person.contact_hidden && person.email && <bdi className="wrap-anywhere">{person.email}</bdi>}
      {manages(user, person) && <>
        <Profile {...props} person={person} />
        {person.status === "INVITED" && <Command {...command} label={t("resend")}
          run={async () => t((await api.resend(id)).invitation_queued ? "queued" : "notQueued")} />}
        {id !== user.id && (person.status === "SUSPENDED"
          ? <Command {...command} label={t("activate")} run={async () => {
              const { invitation_queued: queued } = await api.reactivate(id);
              return t(queued === null ? "done" : queued ? "queued" : "notQueued");
            }} />
          : <Command {...command} label={t("suspend")} run={async () => {
              await api.suspend(id);
              return t("done");
            }} />)}
      </>}
    </>}
  </Results>;
}

type Agency = components["schemas"]["AgencySummaryOut"];

function PlatformInvitation(props: AdminProps) {
  const query = props.api.useAgencies();
  const rows = query.data?.pages.flatMap(page => page.items).filter(row => row.is_active) ?? [];
  return <Results locale={props.locale} query={query}>
    {query.isSuccess && <Invitation {...props} agencies={rows} loading={query.isFetching} />}
  </Results>;
}

function Invitation(props: AdminProps & { agencies?: Agency[]; loading?: boolean }) {
  const { api, user, locale } = props;
  const { t } = locale;
  const roles = api.useRoles();
  const command = useCommand(props);
  const platform = user.role_code === "PLATFORM_ADMIN";
  if (!platform && !user.agency) return null;
  const choices = platform ? roles.data ?? [] : assignable(props, roles.data, user.agency?.id ?? null);
  const agency: Input = {
    key: "agency_id", label: t("agencyChoice"), limit: 36, schema: z.union([z.uuid(), z.literal("")]),
    choices: props.agencies?.map(row => ({ value: row.id, label: row.name })),
  };
  return <Results locale={locale} query={roles} empty={!choices.length}>
    <Command {...command} label={t("invite")} inputs={[
      text("full_name", t("full_name")),
      { key: "email", label: t("email"), limit: 254, schema: z.email().max(254) },
      roleInput(props, choices),
      ...(platform ? [agency] : []),
    ]} run={async values => {
      const role = choices.find(candidate => candidate.code === values.role_code);
      if (!role) throw new Invalid({ role_code: t("invalidField") });
      // A platform admin names the agency (blank: none); anyone else invites into their own agency.
      const agency_id = platform ? (values.agency_id === "" ? null : z.uuid().parse(values.agency_id)) : undefined;
      if (platform && agency_id && (props.loading || !props.agencies?.some(row => row.id === agency_id))) {
        throw new Invalid({ agency_id: t("invalidField") });
      }
      if (platform && (role.scope === "AGENCY") !== (agency_id !== null)) {
        throw new Invalid({ agency_id: t("errors.role_scope_mismatch") });
      }
      const { invitation_queued } = await api.invite({
        full_name: value(values, "full_name"), email: value(values, "email"), role_code: role.code,
        ...(agency_id !== undefined && { agency_id }),
      });
      return t(invitation_queued ? "queued" : "notQueued");
    }} />
  </Results>;
}

export function People(props: AdminProps) {
  const { api, locale } = props;
  const { t } = locale;
  const [selected, select] = useState<string>();
  const query = api.usePeople();
  const rows = query.data?.pages.flatMap(page => page.items);
  return <>
    {props.user.role_code === "PLATFORM_ADMIN" ? <PlatformInvitation {...props} /> : <Invitation {...props} />}
    <Results locale={locale} query={query} empty={!rows?.length}>
      {rows?.map(row => <div key={row.id} className="grid gap-2 rounded-lg bg-surface-raised p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Action expanded={selected === row.id} label={row.full_name} variant="secondary" onPress={() => { select(row.id === selected ? undefined : row.id); }} />
          <p className="text-sm text-fg-muted">{t(row.status)}</p>
        </div>
        {selected === row.id && <Detail id={row.id} {...props} />}
      </div>)}
    </Results>
  </>;
}
