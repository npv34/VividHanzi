import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "../../../src/components/ui/Button.tsx";
import { PageHeader } from "../../../src/components/ui/PageHeader.tsx";
import { useAdminAuth } from "../auth/adminAuthContext.ts";
import { Dialog } from "../components/Dialog.tsx";
import { Pagination } from "../components/Pagination.tsx";
import { usePages } from "../components/pagination.ts";
import { Tabs } from "../components/Tabs.tsx";
import { useToast } from "../components/toastContext.ts";
import { text } from "../text.ts";
import { classErrorText } from "./classError.ts";
import { createClass, listClasses, type TeacherClass } from "./classesApi.ts";

export function ClassesPage() {
  const auth = useAdminAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [classes, setClasses] = useState<TeacherClass[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const client = auth.status === "ready" ? auth.client : null;
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    listClasses(client, tab === "archived").then(
      (list) => {
        if (cancelled) return;
        setClasses(list);
        setLoadFailed(false);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [client, tab, reload]);

  const shown = classes?.filter(
    (c) => (c.archivedAt !== null) === (tab === "archived"),
  );
  const paged = usePages(shown ?? []);

  if (auth.status !== "ready") return null;
  const isAdmin = auth.role === "admin";
  const columns = isAdmin
    ? [...text.classes.columns, text.classes.teacherColumn]
    : text.classes.columns;

  const create = async () => {
    if (!client || busy) return;
    setBusy(true);
    try {
      const id = await createClass(client, name.trim());
      void navigate(`/classes/${id}`);
    } catch (error) {
      toast.error(text.classes.createError(classErrorText(error)));
      setBusy(false);
    }
  };

  const table = (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-line text-sm text-ink-muted">
            {columns.map((header) => (
              <th key={header} scope="col" className="px-3 py-2 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {paged.shown.map((c) => (
            <tr
              key={c.id}
              onClick={() => void navigate(`/classes/${c.id}`)}
              className="cursor-pointer hover:bg-paper"
            >
              <td className="px-3 py-2 font-semibold">
                <Link
                  to={`/classes/${c.id}`}
                  className="text-accent-strong hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  {c.name}
                </Link>
              </td>
              <td className="px-3 py-2 font-mono">{c.joinCode ?? "—"}</td>
              <td className="px-3 py-2 tabular-nums">{c.memberCount}</td>
              <td className="px-3 py-2 tabular-nums">
                {c.pendingCount > 0 ? (
                  <span
                    data-badge
                    className="inline-block rounded-full bg-status-changes px-2 py-0.5 text-sm font-medium text-status-changes-ink"
                  >
                    {c.pendingCount}
                  </span>
                ) : (
                  0
                )}
              </td>
              {isAdmin && (
                <td className="px-3 py-2 text-sm text-ink-muted">
                  {c.teacherEmail}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {shown?.length === 0 && (
        <p className="p-4 text-ink-muted">{text.classes.empty}</p>
      )}
    </div>
  );

  const body = shown ? (
    <>
      {table}
      <Pagination {...paged.pager} />
    </>
  ) : loadFailed ? null : (
    <p role="status">{text.loading}</p>
  );

  return (
    <>
      <PageHeader
        title={text.navClasses}
        actions={
          <Button
            onClick={() => {
              setName("");
              setBusy(false);
              setCreating(true);
            }}
          >
            {text.classCreate}
          </Button>
        }
      />
      {loadFailed && (
        <div className="mb-4 flex items-center gap-3">
          <p role="alert" className="text-danger">
            {text.classes.loadError}
          </p>
          <Button variant="secondary" onClick={() => setReload((n) => n + 1)}>
            {text.retry}
          </Button>
        </div>
      )}
      <Tabs
        label={text.classes.tabs}
        selected={tab}
        onSelect={(id) => {
          setClasses(null);
          setTab(id as "active" | "archived");
          paged.restart();
        }}
        tabs={[
          {
            id: "active",
            label: text.classes.active,
            panel: tab === "active" ? body : null,
          },
          {
            id: "archived",
            label: text.classes.archived,
            panel: tab === "archived" ? body : null,
          },
        ]}
      />
      <Dialog
        title={text.classCreate}
        open={creating}
        onClose={() => setCreating(false)}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <label className="flex flex-col gap-1">
            {text.classes.nameLabel}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className="min-h-11 rounded-xl border border-line bg-surface px-3 py-2"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreating(false)}>
              {text.classes.cancel}
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {text.classCreate}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
