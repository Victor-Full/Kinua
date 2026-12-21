import {
  Activity,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import { routes } from "@/shared/routes";

type NavItem = {
  label: string;
  /** Nome no topo da página, quando difere do menu. */
  title?: string;
  href: string;
  icon: LucideIcon;
  matches: (path: string) => boolean;
};

const inside = (base: string) => (path: string) =>
  path === base || path.startsWith(base + "/");

export const navigation: NavItem[] = [
  {
    label: "Início",
    href: routes.home,
    icon: LayoutDashboard,
    matches: (path) => path === routes.home,
  },
  {
    label: "Pacientes",
    href: routes.patients,
    icon: Users,
    matches: inside(routes.patients),
  },
  {
    label: "Avaliações",
    href: routes.assessments,
    icon: ClipboardList,
    matches: (path) => path === routes.assessments,
  },
  {
    label: "Análise",
    title: "Avaliação corporal",
    href: routes.newAssessment(),
    icon: Activity,
    matches: (path) => path.startsWith(routes.assessments + "/"),
  },
  {
    label: "Protocolos",
    href: routes.protocols(),
    icon: ClipboardList,
    matches: inside(routes.protocols()),
  },
  {
    label: "ROM",
    href: routes.rom(),
    icon: Activity,
    matches: inside(routes.rom()),
  },
  {
    label: "Relatórios",
    href: routes.reports,
    icon: FileText,
    matches: inside(routes.reports),
  },
  {
    label: "Configurações",
    href: routes.settings,
    icon: Settings,
    matches: inside(routes.settings),
  },
];

export function currentItem(path: string): NavItem | undefined {
  return navigation.find((item) => item.matches(path));
}
