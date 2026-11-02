import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect } from "react";
import { createBrowserRouter, Link } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AppShell } from "./components/AppShell";
import { ErrorState, Spinner } from "./components/ui";
import { onUnauthorized } from "./lib/api";
import { keys, useAuthStatus } from "./lib/hooks";
import { ChatPage } from "./pages/ChatPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DecisionsPage } from "./pages/DecisionsPage";
import { GoalsPage } from "./pages/GoalsPage";
import { InboxPage } from "./pages/InboxPage";
import { JournalPage } from "./pages/JournalPage";
import { LoginPage } from "./pages/LoginPage";
import { MemoriesPage } from "./pages/MemoriesPage";
import { NotePage } from "./pages/NotePage";
import { NotesPage } from "./pages/NotesPage";
import { PeoplePage } from "./pages/PeoplePage";
import { PersonPage } from "./pages/PersonPage";
import { ProjectPage } from "./pages/ProjectPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { ReviewPage } from "./pages/ReviewPage";
import { ReviewsPage } from "./pages/ReviewsPage";
import { SelfPage } from "./pages/SelfPage";
import { SharePage } from "./pages/SharePage";
import { SettingsPage } from "./pages/SettingsPage";
import { StudyPage } from "./pages/StudyPage";
import { StudyReviewPage } from "./pages/StudyReviewPage";

// O mapa (React Flow) é carregado só quando aberto, para o app iniciar mais rápido no celular.
const MapPage = lazy(() => import("./pages/MapPage").then((m) => ({ default: m.MapPage })));

function AuthGate() {
  const client = useQueryClient();
  const { data, isLoading, error, refetch } = useAuthStatus();

  // Sessão expirada em qualquer requisição: volta para a tela de login.
  useEffect(() => onUnauthorized(() => client.invalidateQueries({ queryKey: keys.auth })), [client]);

  if (isLoading) {
    return (
      <div className="min-h-dvh grid place-items-center">
        <Spinner label="Abrindo o Constela" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="min-h-dvh grid place-items-center px-4">
        <ErrorState error={error ?? new Error("Não foi possível falar com o servidor.")} onRetry={() => refetch()} className="max-w-md" />
      </div>
    );
  }
  if (!data.authenticated) return <LoginPage status={data} />;
  return <AppShell />;
}

function NotFound() {
  return (
    <div className="max-w-md">
      <h1 className="text-[26px] font-semibold">Página não encontrada</h1>
      <p className="text-text-2 mt-2">Esse endereço não existe no Constela.</p>
      <Link to="/" className="inline-block mt-4 text-gold-fg hover:underline">
        Voltar ao painel
      </Link>
    </div>
  );
}

function RouteError() {
  return (
    <div className="min-h-dvh grid place-items-center px-4">
      <ErrorState error={new Error("Algo deu errado ao abrir esta tela. Recarregue a página.")} onRetry={() => window.location.reload()} className="max-w-md" />
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <AuthGate />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "pessoas", element: <PeoplePage /> },
      { path: "pessoas/:id", element: <PersonPage /> },
      { path: "memorias", element: <MemoriesPage /> },
      {
        path: "mapa",
        element: (
          <Suspense fallback={<Spinner label="Abrindo o mapa" />}>
            <MapPage />
          </Suspense>
        ),
      },
      { path: "entrada", element: <InboxPage /> },
      { path: "compartilhar", element: <SharePage /> },
      { path: "notas", element: <NotesPage /> },
      { path: "notas/:id", element: <NotePage /> },
      { path: "projetos", element: <ProjectsPage /> },
      { path: "projetos/:id", element: <ProjectPage /> },
      { path: "metas", element: <GoalsPage /> },
      { path: "estudos", element: <StudyPage /> },
      { path: "estudos/revisar", element: <StudyReviewPage /> },
      { path: "diario", element: <JournalPage /> },
      { path: "decisoes", element: <DecisionsPage /> },
      { path: "revisoes", element: <ReviewsPage /> },
      { path: "eu", element: <SelfPage /> },
      { path: "chat", element: <ChatPage /> },
      { path: "revisar", element: <ReviewPage /> },
      { path: "configuracoes", element: <SettingsPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}

