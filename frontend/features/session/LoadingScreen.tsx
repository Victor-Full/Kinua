import KinuaLogo from "@/shared/brand/KinuaLogo";

export default function LoadingScreen() {
  return (
    <main className="loading-screen">
      <div className="brand-pulse">
        <KinuaLogo variant="symbol" size={66} />
      </div>
      <p>Carregando sua clínica…</p>
    </main>
  );
}
