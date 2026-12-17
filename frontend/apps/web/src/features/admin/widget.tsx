import { useState } from "react";
import { directory, teams, type Gateway } from "@rescuevision/api";
import type { AdminProps } from "../common";
import { Agencies, Audit } from "./administration";
import { People } from "./people";
import { TeamsPanel, VehiclesPanel } from "./resources";

interface Widget extends Omit<AdminProps, "api"> {
  client: Gateway;
  name: "agencies" | "audit_log" | "users" | "teams";
}

export default function DirectoryWidget({ client, user, locale, name }: Widget) {
  const [api] = useState(() => directory(client, user));
  const [resources] = useState(() => teams(client, user));
  const props = { user, locale, api };
  switch (name) {
    case "agencies": return <Agencies {...props} />;
    case "audit_log": return <Audit {...props} />;
    case "users": return <People {...props} />;
    case "teams": return <>
      <TeamsPanel user={user} locale={locale} api={resources} />
      <VehiclesPanel user={user} locale={locale} api={resources} />
    </>;
  }
}
