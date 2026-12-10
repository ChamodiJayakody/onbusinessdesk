"use client";

import { DEPARTMENTS, type DepartmentKey } from "@obd/domain";
import { createContext, useContext } from "react";

/** The names this business gave its departments (Settings → Departments), for the page labels. */
const Names = createContext<Partial<Record<DepartmentKey, string>>>({});

export function DepartmentNamesProvider({
  names,
  children,
}: {
  names: Partial<Record<DepartmentKey, string>>;
  children: React.ReactNode;
}) {
  return <Names.Provider value={names}>{children}</Names.Provider>;
}

/**
 * A page's small label above its title. When it is a department's default name ("Operations"),
 * shows the name the business uses for it instead ("Delivery").
 */
export function DepartmentLabel({ text }: { text: string }) {
  const names = useContext(Names);
  const dept = DEPARTMENTS.find((d) => d.title === text);
  return <>{(dept && names[dept.key]) || text}</>;
}
