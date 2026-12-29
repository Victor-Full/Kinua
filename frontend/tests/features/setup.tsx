import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { Clinic, Member, Patient, User } from "@/engines/api/types";
import AppProviders from "@/shared/providers/AppProviders";
import {
  UnsavedChangesProvider,
  useUnsavedChanges,
} from "@/shared/providers/UnsavedChanges";

// Chamada sem simulação ia para a rede de verdade, e o teste seguia sem avisar.
const network = vi.fn(async (url: unknown) => {
  throw new Error("Chamada sem simulação: " + String(url));
});

beforeEach(() => {
  network.mockClear();
  vi.stubGlobal("fetch", network);
  // O happy-dom não abre <dialog> como janela.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  expect(network.mock.calls.map(([url]) => url)).toEqual([]);
});

function Pending() {
  return <output>{useUnsavedChanges().pending ? "pendente" : "salvo"}</output>;
}

/** Monta a tela com os mesmos provedores do app e mostra se há pendência. */
export const renderScreen = (screen: React.ReactNode) =>
  render(
    <AppProviders>
      <UnsavedChangesProvider>
        {screen}
        <Pending />
      </UnsavedChangesProvider>
    </AppProviders>,
  );

export const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
export const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
export const click = (name: string | RegExp) => fireEvent.click(button(name));
export const check = (label: string) =>
  fireEvent.click(screen.getByLabelText(label));
export const sendFile = (file: File) =>
  fireEvent.change(document.querySelector("input[type=file]")!, {
    target: { files: [file] },
  });

export const user: User = {
  id: "u1",
  name: "Ana",
  email: "ana@qa.local",
  role: "admin",
  clinic_id: "c1",
  clinic_name: "Clínica Fictícia",
  clinics: [
    { id: "c1", name: "Clínica Fictícia", role: "admin", invite: false },
  ],
  ending: null,
};

export const patient: Patient = {
  id: "p1",
  name: "Paciente QA",
  birth_date: "1990-01-02",
  revision: "r1",
  details: { occupation: "Atleta", height_cm: 170 },
};

const access = { code: "active" } as Clinic["access"];

export const clinic: Clinic = {
  id: "c1",
  name: "Clínica QA",
  is_demo: false,
  is_active: true,
  plan_code: "annual",
  subscription_status: "active",
  access_starts_at: null,
  access_expires_at: null,
  max_users: null,
  access,
};

export const member: Member = {
  id: "m1",
  name: "Bia",
  email: "bia@qa.local",
  role: "physiotherapist",
  clinic_id: "c1",
  is_active: true,
  access_starts_at: null,
  access_expires_at: null,
  last_login_at: null,
  two_factor: false,
  access,
};
