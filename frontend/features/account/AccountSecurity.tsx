"use client";
import ChangePassword from "./ChangePassword";
import Devices from "./Devices";
import TwoFactor from "./TwoFactor";

/** O que cada pessoa controla da própria conta, em qualquer clínica. */
export default function AccountSecurity() {
  return (
    <>
      <TwoFactor />
      <ChangePassword />
      <Devices />
    </>
  );
}
