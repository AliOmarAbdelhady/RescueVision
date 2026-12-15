import { useState } from "react";
import { z } from "zod";
import { Action, Command } from "@rescuevision/ui";
import { type AdminProps, nameInput, Results, useCommand, value } from "./shared";

function Person(props: AdminProps & { id: string }) {
  const { api, user, locale, id } = props;
  const { t } = locale;
  const command = useCommand(props);
  const query = api.useUser(id);
  const person = query.data;
  const manage = person && (user.permissions.includes("agency.manage") ||
    (user.agency && person.agency_id === user.agency.id));
  return <Results locale={locale} query={query}>
    {person && <>
      <p>{t(person.status)}</p>
      <bdi>{person.role_code}</bdi>
      {!person.contact_hidden && <bdi className="wrap-anywhere">{person.email}</bdi>}
      {manage && <>
        <Command {...command} label={t("editUser")} inputs={[nameInput(t("full_name"), person.full_name)]}
          run={async values => {
            await api.edit(id, { full_name: value(values, "name") });
            return t("done");
          }} />
        {person.status === "INVITED" && <Command {...command} label={t("resend")}
          run={async () => t((await api.resend(id)).data?.invitation_queued ? "queued" : "notQueued")} />}
        {id !== user.id && (person.status === "SUSPENDED"
          ? <Command {...command} label={t("activate")} run={async () => {
              const { data } = await api.activate(id);
              return t(data?.invitation_queued === false ? "notQueued" : "done");
            }} />
          : <Command {...command} label={t("suspend")} run={async () => {
              await api.suspend(id);
              return t("done");
            }} />)}
      </>}
    </>}
  </Results>;
}

function Invitation(props: AdminProps) {
  const { api, user, locale } = props;
  const { t } = locale;
  const command = useCommand(props);
  const roles = api.useRoles();
  const platform = user.permissions.includes("agency.manage");
  const choices = roles.data?.filter(role => platform || role.scope === "AGENCY")
    .map(role => ({ value: role.code, label: role.name })) ?? [];
  const agency = { key: "agency", label: t("agencyId"), limit: 36, schema: z.union([z.uuid(), z.literal("")]) };
  return <Results locale={locale} query={roles} empty={!choices.length}>
    <Command {...command} label={t("invite")} inputs={[
      nameInput(t("full_name")),
      { key: "email", label: t("email"), limit: 254, schema: z.email().max(254) },
      { key: "role", label: t("role"), limit: 64, schema: z.string().min(1).max(64), choices },
      ...(platform ? [agency] : []),
    ]} run={async values => {
      const role = roles.data?.find(candidate => candidate.code === values.role);
      const agency_id = platform ? values.agency || null : user.agency?.id;
      if (!role || (role.scope === "AGENCY") !== Boolean(agency_id)) {
        return t("errors.role_scope_mismatch");
      }
      const { data } = await api.invite({
        full_name: value(values, "name"), email: value(values, "email"), role_code: role.code, agency_id,
      });
      return t(data?.invitation_queued ? "queued" : "notQueued");
    }} />
  </Results>;
}

export function People(props: AdminProps) {
  const { api, locale } = props;
  const [selected, select] = useState<string>();
  const query = api.usePeople();
  const rows = query.data?.pages.flatMap(page => page.items);
  return <>
    <Invitation {...props} />
    <Results locale={locale} query={query} empty={!rows?.length}>
      {rows?.map(row => <div key={row.id} className="grid gap-2 rounded-lg bg-surface-raised p-3">
        <Action label={row.full_name} variant="secondary" onPress={() => { select(row.id === selected ? undefined : row.id); }} />
        {selected === row.id && <Person id={row.id} {...props} />}
      </div>)}
    </Results>
  </>;
}
