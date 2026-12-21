"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import { PageHeader } from "@/components/common/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getSourceText, liveApi, productApi, scriptApi, verificationApi } from "@/lib/api";
import type { LiveSession } from "@/lib/api";
import type { Product, ProductSource, Script, ScriptVerification } from "@/types";

function message(error: unknown) {
  return error instanceof Error ? error.message : "请求失败，请重试";
}

function useLoad<T>(load: () => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let active = true;
    load().then(
      (data) => { if (active) setState({ data }); },
      (error) => { if (active) setState({ error: message(error) }); },
    );
    return () => { active = false; };
  }, [load, revision]);
  return { ...state, reload: () => setRevision((value) => value + 1) };
}

async function context(session: LiveSession) {
  const [product, script, reports] = await Promise.all([
    session.product_id ? productApi.get(session.product_id) : null,
    session.script_id ? scriptApi.get(session.script_id) : null,
    session.script_id ? verificationApi.list(session.script_id) : [],
  ]);
  return { product, script, report: reports[0] as ScriptVerification | undefined };
}

function confirmed(session: LiveSession, script: Script | null) {
  return !!script && session.confirmed_script_id === script.id && script.verificationStatus === "pass";
}

function verifyLabel(script: Script | null, report?: ScriptVerification) {
  if (!script) return "尚未选择话术";
  if (script.verificationStatus === "pass") return "事实核验通过";
  return report?.issues.length ? `${report.issues.length} 项待核验` : "待运行事实核验";
}

async function loadNext() {
  const session = await liveApi.next();
  return session ? { session, ...await context(session) } : null;
}

export function NextLiveCard() {
  const { data, error, reload } = useLoad(loadNext);
  const prep = data ? `/live-prep/${data.session.id}` : "/live-prep/new";
  const ready = data && confirmed(data.session, data.script);
  const action = !data ? "创建直播场次" : ready ? "进入提词"
    : !data.product ? "绑定商品" : !data.script ? "选择话术版本"
    : data.script.verificationStatus !== "pass" ? "处理待核验项" : "确认话术版本";
  const href = !data ? prep : ready ? `${prep}/prompter`
    : !data.script ? `${prep}#binding`
    : data.script.verificationStatus !== "pass" ? `${prep}#verification` : `${prep}#confirm`;
  return (
    <Card>
      <CardHeader><CardTitle>下一场直播</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {error ? <p role="alert">{error} <Button onClick={reload}>重试</Button></p> :
          data === undefined ? <p>正在读取场次…</p> : <>
            {data ? <>
              <p className="text-lg font-semibold">{data.session.title}</p>
              <p>开播时间：{new Date(data.session.starts_at).toLocaleString()}</p>
              <p>商品：{data.product?.name ?? "未绑定"} · 话术：{data.script ? `${data.script.title} v${data.script.version}` : "未选择"}</p>
              <p>{verifyLabel(data.script, data.report)}</p>
            </> : <p>暂无待开播场次。</p>}
            <div className="flex flex-wrap gap-2">
              <Link className={buttonVariants()} href={href}>{action}</Link>
              {ready && <Link className={buttonVariants({ variant: "outline" })} href={prep}>返回准备</Link>}
              {data && <Link className={buttonVariants({ variant: "outline" })} href="/live-prep/new">新建场次</Link>}
            </div>
          </>}
      </CardContent>
    </Card>
  );
}

export function NewLiveSession() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const startsAt = new Date(String(form.get("startsAt")));
    if (!Number.isFinite(+startsAt) || +startsAt <= Date.now()) {
      setError("请选择未来的开播时间");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const row = await liveApi.create(String(form.get("title")), startsAt.toISOString());
      router.push(`/live-prep/${row.id}`);
    } catch (error) {
      setError(message(error));
      setBusy(false);
    }
  }
  return <div className="space-y-6">
    <PageHeader title="创建直播场次" description="填写场次名称和本地开播时间。" />
    <Card><CardContent>
      <form className="max-w-md space-y-4" onSubmit={create}>
        <label className="block space-y-1">场次名称<Input name="title" required maxLength={120} placeholder="川西五日游专场" /></label>
        <label className="block space-y-1">开播时间<Input name="startsAt" required type="datetime-local" /></label>
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy}>创建场次</Button>
      </form>
    </CardContent></Card>
  </div>;
}

function BindingForm({ session, products, scripts, busy, save }: {
  session: LiveSession; products: Product[]; scripts: Script[]; busy: boolean;
  save: (productId: string | null, scriptId: string | null) => void;
}) {
  const [product, setProduct] = useState(session.product_id ?? "");
  const [script, setScript] = useState(session.script_id ?? "");
  return <form className="flex flex-col items-start gap-3" onSubmit={(event) => {
    event.preventDefault();
    save(product || null, script || null);
  }}>
    <label className="space-y-1">绑定商品
      <select className="block max-w-full rounded border bg-background p-2" value={product}
        onChange={(event) => { setProduct(event.target.value); setScript(""); }}>
        <option value="">请选择商品</option>
        {products.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <label className="space-y-1">指定话术版本
      <select className="block max-w-full rounded border bg-background p-2" value={script} disabled={!product}
        onChange={(event) => setScript(event.target.value)}>
        <option value="">请选择版本</option>
        {scripts.filter((item) => item.productId === product).map((item) =>
          <option key={item.id} value={item.id}>{item.title} · v{item.version}</option>)}
      </select>
    </label>
    {products.length === 0 && <Link className="underline" href="/products/import">导入商品</Link>}
    {product && !scripts.some((item) => item.productId === product) && <Link className="underline" href="/scripts">前往话术工作台生成话术</Link>}
    <Button disabled={busy || (product === (session.product_id ?? "") && script === (session.script_id ?? ""))}>保存商品与版本</Button>
  </form>;
}

function SourceExcerpt({ source }: { source: ProductSource }) {
  const [state, setState] = useState<{ text?: string; error?: string; busy?: boolean }>({});
  const [open, setOpen] = useState(false);
  async function toggle() {
    setOpen(!open);
    if (open || state.text !== undefined) return;
    setState({ busy: true });
    try {
      setState({ text: (await getSourceText(source.id)).text });
    } catch (error) {
      setState({ error: message(error) });
    }
  }
  return <div>
    <Button variant="outline" disabled={state.busy} aria-expanded={open} onClick={() => void toggle()}>
      {open ? "收起原文" : "查看原文"}：{source.reference || source.name}
    </Button>
    {open && (state.error ? <p role="alert">{state.error}</p> :
      <p className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded border p-3">
        {state.busy ? "正在读取原文…" : state.text || "暂无已提取的原文"}
      </p>)}
  </div>;
}

export function LivePreparation({ id }: { id: string }) {
  const load = useCallback(async () => {
    const [session, products, scripts] = await Promise.all([liveApi.get(id), productApi.list(), scriptApi.list()]);
    return { session, products, scripts, ...await context(session) };
  }, [id]);
  const { data, error, reload } = useLoad(load);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setActionError("");
    try {
      await action();
      reload();
    } catch (error) {
      setActionError(message(error));
    } finally {
      setBusy(false);
    }
  }
  if (error) return <p role="alert">{error} <Button onClick={reload}>重试</Button></p>;
  if (!data) return <p>正在读取开播准备…</p>;
  const { session, product, script, report, products, scripts } = data;
  const ready = confirmed(session, script);
  return <div className="space-y-6">
    <Link className="underline" href="/dashboard">返回工作台</Link>
    <PageHeader title={`开播准备 · ${session.title}`} description={`开播时间：${new Date(session.starts_at).toLocaleString()}`} />
    {actionError && <p role="alert">{actionError}</p>}
    <Card id="binding">
      <CardHeader><CardTitle>1. 商品与话术</CardTitle></CardHeader>
      <CardContent><BindingForm key={`${session.product_id}:${session.script_id}`} {...{ session, products, scripts, busy }}
        save={(productId, scriptId) => void act(() => liveApi.bind(id, productId, scriptId))} /></CardContent>
    </Card>
    <Card id="verification">
      <CardHeader><CardTitle>2. 话术原文与事实核验</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p>{verifyLabel(script, report)}</p>
        {product && <Link className="underline" href={`/products/${product.id}`}>查看商品资料与原文依据</Link>}
        {product?.sources.filter((source) => source.status === "ready").map((source) =>
          <SourceExcerpt key={source.id} source={source} />)}
        {script && <>
          <p className="font-semibold">{script.title} · v{script.version}</p>
          {[...script.sections].sort((a, b) => a.position - b.position).map((section) => <details key={section.id}>
            <summary>{section.title || "话术段落"}</summary>
            <p className="whitespace-pre-wrap">{section.content}</p>
            {section.sourceReference && <p className="text-sm text-muted-foreground">原文引用：{section.sourceReference}</p>}
          </details>)}
          {report && <p>{report.summary}</p>}
          {!!report?.issues.length && <ul className="space-y-3">{report.issues.map((issue) => <li key={issue.id} className="rounded border p-3">
            <p>{issue.message}</p>
            {issue.quote && <blockquote>待核验原句：{issue.quote}</blockquote>}
            {issue.sourceReference && <p>原文引用：{issue.sourceReference}</p>}
            {issue.suggestion && <p>修改建议：{issue.suggestion}</p>}
          </li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void act(() => verificationApi.verify(script.id))}>运行事实核验</Button>
            <Link className={buttonVariants({ variant: "outline" })} href={`/scripts/${script.id}?liveSession=${encodeURIComponent(id)}`}>打开话术编辑器</Link>
          </div>
          <p className="text-sm text-muted-foreground">修改后请保存为新版本，再回到此页选择新版本、重新核验与确认。</p>
        </>}
      </CardContent>
    </Card>
    <Card id="confirm">
      <CardHeader><CardTitle>3. 确认版本并提词</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p>{ready ? `已确认 v${script?.version}` : "未确认 · 仅可确认通过事实核验的版本"}</p>
        {ready ? <Link className={buttonVariants()} href={`/live-prep/${id}/prompter`}>进入提词</Link> :
          <Button disabled={busy || script?.verificationStatus !== "pass"}
            onClick={() => script && void act(() => liveApi.confirm(id, script.id))}>确认当前版本</Button>}
      </CardContent>
    </Card>
  </div>;
}

export function LivePrompter({ id }: { id: string }) {
  const load = useCallback(() => liveApi.prompter(id), [id]);
  const { data, error } = useLoad(load);
  const [index, setIndex] = useState(0);
  const [large, setLarge] = useState(false);
  const sections = data ? [...data.sections].sort((a, b) => a.position - b.position) : [];
  const section = sections[index];
  return <div className="space-y-6">
    <Link className="underline" href={`/live-prep/${id}`}>返回开播准备</Link>
    <PageHeader title="本地提词" description={data ? `${data.title} · 已确认 v${data.version}` : undefined} />
    {error ? <p role="alert">{error}</p> : !data ? <p>正在读取已确认话术…</p> : section && <Card>
      <CardHeader><CardTitle>{index + 1} / {sections.length} · {section.title || "话术段落"}</CardTitle></CardHeader>
      <CardContent className="space-y-6">
        <p className={`whitespace-pre-wrap break-words leading-relaxed ${large ? "text-5xl" : "text-3xl"}`} aria-live="polite">{section.content}</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={index === 0} onClick={() => setIndex(index - 1)}>上一段</Button>
          <Button disabled={index >= sections.length - 1} onClick={() => setIndex(index + 1)}>下一段</Button>
          <Button variant="outline" aria-pressed={large} onClick={() => setLarge(!large)}>加大字号</Button>
        </div>
      </CardContent>
    </Card>}
  </div>;
}
