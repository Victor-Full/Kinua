"use client";
import UserAccess from "@/features/access/UserAccess";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import PlatformStatus from "./PlatformStatus";

export default function PlatformUsers() {
  const { data: clinics, refreshing, error } = useApiQuery(queries.clinics());
  return (
    <>
      <PlatformStatus busy={refreshing} error={error} />
      <UserAccess platform clinics={clinics} />
    </>
  );
}
