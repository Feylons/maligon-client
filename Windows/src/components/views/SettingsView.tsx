import React, { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { AppPreferences, CoreSettings } from "@/types";
import { translations } from "@/lib/i18n";

interface SettingsViewProps {
  preferences: AppPreferences;
  core: CoreSettings;
  onSavePreferences: (prefs: AppPreferences) => Promise<void>;
  onSaveCore: (core: CoreSettings, reconnect: boolean) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  core,
  onSavePreferences,
  onSaveCore,
}) => {
  const t = translations[preferences.language];
  const [prefs, setPrefs] = useState<AppPreferences>(structuredClone(preferences));
  const [bypass, setBypass] = useState(core.system_proxy_bypass);

  useEffect(() => {
    setPrefs(structuredClone(preferences));
  }, [preferences]);

  useEffect(() => {
    setBypass(core.system_proxy_bypass);
  }, [core.system_proxy_bypass]);

  const handleSave = async () => {
    await onSavePreferences(prefs);
    if (bypass !== core.system_proxy_bypass) {
      await onSaveCore({ ...core, system_proxy_bypass: bypass }, true);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">{t.settings.title}</h2>
        <Button variant="emerald" size="sm" onClick={handleSave}>
          <Save className="h-4 w-4" />
          {t.settings.save}
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">UI & Startup</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t.settings.language}</Label>
              <Select
                value={prefs.language}
                onChange={(e) =>
                  setPrefs({ ...prefs, language: e.target.value as "ru" | "en" })
                }
              >
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t.settings.theme}</Label>
              <Select
                value={prefs.theme}
                onChange={(e) =>
                  setPrefs({ ...prefs, theme: e.target.value as "dark" | "light" })
                }
              >
                <option value="dark">{t.settings.dark}</option>
                <option value="light">{t.settings.light}</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label>{t.settings.autostart}</Label>
              <Switch
                checked={prefs.autostart}
                onCheckedChange={(v) => setPrefs({ ...prefs, autostart: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label>{t.settings.autoConnect}</Label>
              <Switch
                checked={prefs.auto_connect}
                onCheckedChange={(v) => setPrefs({ ...prefs, auto_connect: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label>{t.settings.startMinimized}</Label>
              <Switch
                checked={prefs.start_minimized}
                onCheckedChange={(v) => setPrefs({ ...prefs, start_minimized: v })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{t.settings.pingUrl}</Label>
            <Input
              className="font-mono text-xs"
              value={prefs.ping_test_url}
              onChange={(e) => setPrefs({ ...prefs, ping_test_url: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">{t.settings.bypass}</CardTitle>
          <CardDescription>Windows WinINet ProxyOverride</CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            className="font-mono text-xs min-h-[90px]"
            value={bypass}
            onChange={(e) => setBypass(e.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 flex items-center justify-between text-xs text-muted-foreground">
          <span>Maligon VPN v1.0.0 · Rust + Tauri v2 + Xray-core + shadcn/ui</span>
          <span className="font-mono">Xray-core powered</span>
        </CardContent>
      </Card>
    </div>
  );
};
