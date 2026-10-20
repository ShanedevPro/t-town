import { createContext, useContext, type ReactNode } from 'react';
import type { PublicSchoolRegistry } from '../../../shared/schoolRegistry';
const RegistryContext = createContext<PublicSchoolRegistry | null>(null);
export function SchoolRegistryProvider({
  registry,
  children,
}: {
  registry: PublicSchoolRegistry;
  children: ReactNode;
}) {
  return <RegistryContext.Provider value={registry}>{children}</RegistryContext.Provider>;
}
export function useSchoolRegistry() {
  return useContext(RegistryContext);
}
