import React, { useMemo, useState } from "react";
import {
  Activity,
  ClipboardPaste,
  Copy,
  Edit3,
  Link2,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { EmojiText } from "@/components/ui/emoji-text";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProfileEditorDialog, createEmptyProfile } from "@/components/ProfileEditorDialog";
import { AppStateData, ServerProfile, Subscription } from "@/types";
import { cn, formatBytes } from "@/lib/utils";
import { translations } from "@/lib/i18n";

interface ProfilesViewProps {
  data: AppStateData;
  activeId: string | null;
  isConnected: boolean;
  onSelectProfile: (id: string) => Promise<void>;
  onUpsertProfile: (profile: ServerProfile) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onImportClipboard: () => Promise<void>;
  onImportText: (text: string) => Promise<void>;
  onAddSub: (url: string, name?: string) => Promise<void>;
  onRefreshSub: (subId: string) => Promise<void>;
  onDeleteSub: (subId: string) => Promise<void>;
  onPingOne: (id: string) => Promise<void>;
  onPingAll: () => Promise<void>;
  onSelectFastest: () => Promise<void>;
  onExportUri: (id: string) => Promise<string>;
}

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  data,
  activeId,
  onSelectProfile,
  onUpsertProfile,
  onDeleteProfile,
  onImportClipboard,
  onImportText,
  onAddSub,
  onRefreshSub,
  onDeleteSub,
  onPingOne,
  onPingAll,
  onSelectFastest,
  onExportUri,
}) => {
  const t = translations[data.preferences.language];
  const isRu = data.preferences.language === "ru";
  const [search, setSearch] = useState("");
  const [editingProfile, setEditingProfile] = useState<ServerProfile | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subUrl, setSubUrl] = useState("");
  const [subName, setSubName] = useState("");
  const [subLoading, setSubLoading] = useState(false);

  const [textModalOpen, setTextModalOpen] = useState(false);
  const [importText, setImportText] = useState("");

  const [qrUri, setQrUri] = useState<string | null>(null);
  const [qrName, setQrName] = useState<string>("");
  const [pingingAll, setPingingAll] = useState(false);
  const [refreshingSubId, setRefreshingSubId] = useState<string | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.profiles;
    return data.profiles.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.protocol.toLowerCase().includes(q)
    );
  }, [data.profiles, search]);

  const localProfiles = filteredProfiles.filter((p) => p.group_id === "local");

  const handleAddSubscription = async () => {
    if (!subUrl.trim()) return;
    setSubLoading(true);
    try {
      await onAddSub(subUrl.trim(), subName.trim() || undefined);
      setSubUrl("");
      setSubName("");
      setSubModalOpen(false);
    } finally {
      setSubLoading(false);
    }
  };

  const handleImportManualText = async () => {
    if (!importText.trim()) return;
    await onImportText(importText.trim());
    setImportText("");
    setTextModalOpen(false);
  };

  const handlePingAll = async () => {
    setPingingAll(true);
    try {
      await onPingAll();
    } finally {
      setPingingAll(false);
    }
  };

  const handleRefreshSub = async (id: string) => {
    setRefreshingSubId(id);
    try {
      await onRefreshSub(id);
    } finally {
      setRefreshingSubId(null);
    }
  };

  const handleShowQr = async (p: ServerProfile) => {
    const uri = await onExportUri(p.id);
    setQrUri(uri);
    setQrName(p.name);
  };

  const handleCopyUri = async (p: ServerProfile) => {
    const uri = await onExportUri(p.id);
    await navigator.clipboard.writeText(uri);
  };

  const renderServerCard = (p: ServerProfile) => {
    const isActive = p.id === activeId;
    return (
      <div
        key={p.id}
        onClick={() => onSelectProfile(p.id)}
        className={cn(
          "group flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors cursor-pointer",
          isActive
            ? "border-primary bg-md-primary-container/35"
            : "border-md-outline-variant/50 bg-md-surface-low hover:bg-md-surface-high"
        )}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "h-2 w-2 rounded-full shrink-0",
                isActive ? "bg-emerald-400" : "bg-muted-foreground/30"
              )}
            />
            <span className="truncate text-sm font-medium">
              <EmojiText text={p.name} />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pl-4 text-[11px] text-muted-foreground">
            <Badge variant="outline" className="px-1.5 py-0 font-mono uppercase text-[10px]">
              {p.protocol}
            </Badge>
            <Badge variant="secondary" className="px-1.5 py-0 font-mono uppercase text-[10px]">
              {p.transport.transport_type}
            </Badge>
            {p.security.security_type !== "none" && (
              <Badge variant="sky" className="px-1.5 py-0 font-mono uppercase text-[10px]">
                {p.security.security_type}
              </Badge>
            )}
            <span className="font-mono truncate">
              {p.address}:{p.port}
            </span>
          </div>
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => onPingOne(p.id)}
            className="cursor-pointer rounded px-1.5 py-0.5 text-xs font-mono tabular-nums hover:bg-accent"
            title="TCP Ping"
          >
            {p.latency_ms === null ? (
              <span className="text-muted-foreground">— ms</span>
            ) : (
              <Badge
                variant={
                  p.latency_ms < 120 ? "emerald" : p.latency_ms < 250 ? "amber" : "red"
                }
              >
                {p.latency_ms} ms
              </Badge>
            )}
          </button>

          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title={t.profiles.editProfile}
            onClick={() => {
              setEditingProfile(p);
              setEditorOpen(true);
            }}
          >
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title={t.profiles.copyUri}
            onClick={() => handleCopyUri(p)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title={t.profiles.qrCode}
            onClick={() => handleShowQr(p)}
          >
            <QrCode className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-red-400 hover:text-red-300"
            title={t.profiles.delete}
            onClick={() => onDeleteProfile(p.id)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  };

  const renderSubQuota = (sub: Subscription) => {
    const used = (sub.upload_bytes || 0) + (sub.download_bytes || 0);
    const total = sub.total_bytes || 0;
    const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0;
    const expireDate = sub.expire_timestamp
      ? new Date(sub.expire_timestamp * 1000).toLocaleDateString()
      : null;

    return (
      <div className="space-y-1.5 mt-2">
        {total > 0 && <Progress value={pct} />}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground font-mono">
          <span>
            {t.profiles.used}: {formatBytes(used)}
            {total > 0 ? ` / ${formatBytes(total)}` : ` (${t.profiles.unlimited})`}
          </span>
          {expireDate && (
            <span>
              {t.profiles.expires}: {expireDate}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="emerald" size="sm" onClick={onImportClipboard}>
            <ClipboardPaste className="h-4 w-4" />
            {t.profiles.pasteClipboard}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSubModalOpen(true)}>
            <Link2 className="h-4 w-4" />
            {t.profiles.addSub}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setTextModalOpen(true)}>
            <Plus className="h-4 w-4" />
            URI / Base64
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setEditingProfile(createEmptyProfile());
              setEditorOpen(true);
            }}
          >
            <Edit3 className="h-4 w-4" />
            {t.profiles.addManual}
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handlePingAll}
            disabled={pingingAll || data.profiles.length === 0}
          >
            <Activity className={cn("h-4 w-4", pingingAll && "animate-spin")} />
            {t.profiles.pingAll}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onSelectFastest}
            disabled={data.profiles.length === 0}
          >
            <Sparkles className="h-4 w-4" />
            {t.profiles.fastest}
          </Button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder={t.profiles.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Subscriptions */}
      {data.subscriptions.map((sub) => {
        const subProfiles = filteredProfiles.filter((p) => p.group_id === sub.id);
        return (
          <Card key={sub.id}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-sm truncate">
                      <EmojiText text={sub.name} />
                    </h3>
                    <Badge variant="secondary" className="text-[11px]">
                      {subProfiles.length}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground font-mono truncate">
                    {sub.url}
                  </p>
                  {(sub.upload_bytes !== null ||
                    sub.download_bytes !== null ||
                    sub.total_bytes !== null ||
                    sub.expire_timestamp !== null) &&
                    renderSubQuota(sub)}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRefreshSub(sub.id)}
                    disabled={refreshingSubId === sub.id}
                  >
                    <RefreshCw
                      className={cn(
                        "h-3.5 w-3.5",
                        refreshingSubId === sub.id && "animate-spin"
                      )}
                    />
                    {t.profiles.refreshSub}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-red-400"
                    onClick={() => onDeleteSub(sub.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                {subProfiles.map(renderServerCard)}
              </div>
            </CardContent>
          </Card>
        );
      })}

      {/* Local Servers */}
      {localProfiles.length > 0 && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-sm">{t.profiles.localGroup}</h3>
              <Badge variant="secondary">{localProfiles.length}</Badge>
            </div>
            <div className="grid gap-2 md:grid-cols-2">{localProfiles.map(renderServerCard)}</div>
          </CardContent>
        </Card>
      )}

      {data.profiles.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            {t.profiles.noServers}
          </CardContent>
        </Card>
      )}

      {/* Editor Dialog */}
      <ProfileEditorDialog
        profile={editingProfile}
        open={editorOpen}
        onOpenChange={setEditorOpen}
        onSave={onUpsertProfile}
        language={data.preferences.language}
      />

      {/* Add Subscription Dialog */}
      <Dialog open={subModalOpen} onOpenChange={setSubModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t.profiles.addSub}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>URL</Label>
              <Input
                className="font-mono"
                placeholder={t.profiles.subUrlPlaceholder}
                value={subUrl}
                onChange={(e) => setSubUrl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{isRu ? "Название" : "Name"}</Label>
              <Input
                placeholder={t.profiles.subNamePlaceholder}
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setSubModalOpen(false)}>
                {t.profiles.cancel}
              </Button>
              <Button variant="emerald" onClick={handleAddSubscription} disabled={subLoading}>
                {subLoading ? "..." : t.profiles.import}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Import Raw Links Dialog */}
      <Dialog open={textModalOpen} onOpenChange={setTextModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t.profiles.importTextTitle}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea
              className="min-h-[150px] font-mono text-xs"
              placeholder="vless://...&#10;vmess://...&#10;trojan://...&#10;ss://..."
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTextModalOpen(false)}>
                {t.profiles.cancel}
              </Button>
              <Button variant="emerald" onClick={handleImportManualText}>
                {t.profiles.import}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* QR Code Dialog */}
      <Dialog open={!!qrUri} onOpenChange={(v) => !v && setQrUri(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{qrName}</DialogTitle>
          </DialogHeader>
          {qrUri && (
            <div className="flex flex-col items-center gap-4 py-2">
              <div className="rounded-xl bg-white p-4">
                <QRCodeSVG value={qrUri} size={210} />
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => navigator.clipboard.writeText(qrUri)}
              >
                <Copy className="h-4 w-4" />
                {t.profiles.copyUri}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
