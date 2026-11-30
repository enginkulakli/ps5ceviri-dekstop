import { useCallback, useEffect, useState } from "react";

import { SamsungTv } from "./DesktopSections";
import { Ionicons } from "./components/Ionicons";
import { Button, Card, Notice } from "./components/ui";
import { useSettings } from "./settings";
import { dark } from "./theme";

export function SetupWizard({ status, refresh, close }: {
  status: TvStatus | null; refresh: () => Promise<void>; close: () => void;
}) {
  const { settings, update } = useSettings();
  const [step, setStep] = useState(0);
  const [addresses, setAddresses] = useState<string[] | null>(null);
  const [ip, setIp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(true);

  const refreshAddresses = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      if (!window.ps5Desktop) throw new Error("Yerel IP adresini okumak için masaüstü uygulamasını açın.");
      const found = await window.ps5Desktop.getLanAddresses();
      setAddresses(found);
      setIp((previous) => found.includes(previous) ? previous : found.length === 1 ? found[0] : "");
    } catch {
      setAddresses(null);
      setIp("");
      setError(window.ps5Desktop
        ? "Bilgisayarın yerel IP adresi okunamadı. Wi-Fi veya Ethernet bağlantısını kontrol edin."
        : "Yerel IP adresini okumak için masaüstü uygulamasını açın.");
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void refreshAddresses();
  }, [refreshAddresses]);

  function deferSetup() {
    if (settings.tvSetupDecision === "completed" || update({ tvSetupDecision: "skipped" })) close();
  }

  const addressSummary = (
    <div aria-live="polite">
      {scanning ? <p className="hint">Yerel IP adresleri okunuyor…</p>
        : addresses?.length ? <p className="hint">Bulunan IPv4 adresleri · {addresses.join(" · ")}</p>
        : addresses && <p className="hint">Yerel IPv4 adresi bulunamadı. Wi-Fi veya Ethernet bağlantısını kontrol edin.</p>}
      {error && <div role="alert"><Notice kind="error" text={error} /></div>}
    </div>
  );

  return (
    <section aria-labelledby="wizard-heading" className="wizard">
      {step === 0 && (
        <Card>
          <span className="tile-icon"><Ionicons name="tv-outline" size={22} color={dark.brandPrimary} /></span>
          <h2 id="wizard-heading">Hoş geldiniz</h2>
          <p>PS5 oyunlarındaki İngilizce altyazıları Türkçeye çevirmek ve Samsung TV’nizde göstermek için TV’yi aynı yerel ağdaki bilgisayara bağlayın.</p>
          {addressSummary}
          <div className="actions">
            <Button label="TV’yi hazırlamaya başla" onPress={() => setStep(1)} />
            <Button label="TV kurulumunu atla" variant="secondary" onPress={deferSetup} />
          </div>
        </Card>
      )}
      {step === 1 && (
        <Card>
          <h2 id="wizard-heading">Samsung TV’yi hazırlayın</h2>
          <div className="prepare-grid">
            <ol>
              <li>Smart Hub’ı açın ve <strong>Uygulamalar</strong> bölümünü seçin.</li>
              <li>Kumandadan veya ekrandaki sayı tuşlarından <kbd>12345</kbd> tuşlayın. Pencere açılmazsa Uygulamalar içindeki <strong>Ayarlar</strong> bölümünde tekrar deneyin.</li>
              <li><strong>Developer Mode</strong> seçeneğini açın.</li>
              <li>Bilgisayarın TV ile aynı ağdaki yerel IP adresini <strong>Host PC IP</strong> alanına girin ve onaylayın.</li>
              <li>TV’yi yeniden başlatın. Uygulamalar ekranındaki geliştirici modu göstergesini kontrol edin.</li>
            </ol>
            <div className="connection-diagram">
              <div className="tv-diagram" aria-hidden="true">
                <div className="diagram-title">Developer Mode <strong>ON</strong></div>
                <div className="diagram-ip"><span>Host PC IP</span><code>{ip || "—"}</code></div>
                <div className="diagram-ok">OK</div>
              </div>
              <label className="ip-picker">
                Bilgisayarın yerel IP adresi
                <select value={ip} onChange={(event) => setIp(event.target.value)} disabled={!addresses?.length}>
                  <option value="">{addresses?.length ? "TV ile aynı ağdaki adresi seçin" : scanning ? "Adresler okunuyor…" : "Adres bulunamadı"}</option>
                  {addresses?.map((address) => <option key={address} value={address}>{address}</option>)}
                </select>
              </label>
              <Button label="IP adreslerini yenile" variant="secondary" disabled={scanning} loading={scanning} onPress={() => void refreshAddresses()} />
            </div>
          </div>
          {addressSummary}
          <div className="actions">
            <Button label="Devam et" onPress={() => setStep(2)} />
            <Button label="Geri" variant="secondary" onPress={() => setStep(0)} />
            <Button label="TV kurulumunu atla" variant="ghost" onPress={deferSetup} />
          </div>
        </Card>
      )}
      {step === 2 && (
        <>
          <Card>
            <h2 id="wizard-heading">Samsung Tizen 4.0 bağlantısı</h2>
            <p>PS5 Altyazı TV kurulu değilse Tizen Studio’da Device Manager ile TV’yi ekleyin. Samsung Certificate Manager’da TV’nin DUID’sini içeren sertifika profiliyle Tizen 4.0 <code>.wgt</code> paketini imzalayıp TV’ye yükleyin.</p>
            <ol>
              <li>{status?.running ? "Bilgisayardaki TV sunucusu açık." : <>Aşağıdaki <strong>TV sunucusunu başlat</strong> düğmesine basın.</>}</li>
              <li>TV’de <strong>PS5 Altyazı TV</strong> uygulamasını açın. <strong>Tablet IP adresi</strong> alanına bilgisayarın TV ile aynı ağdaki IPv4 adresini{ip ? <> (<strong>{ip}</strong>)</> : ""} ve <strong>Port</strong> alanına <strong>{status?.running ? status.port : settings.tvPort}</strong> yazın. <strong>Tablete bağlan</strong> düğmesine basın.</li>
              <li>PS5’in <strong>HDMI</strong> girişini seçip <strong>HDMI görüntüsünü göster</strong> düğmesine basın.</li>
              <li>Bilgisayarda <strong>Test altyazısı gönder</strong> düğmesine basın. Metin TV’de görünürse <strong>Metni TV’de gördüm</strong> seçeneğiyle kurulumu bitirin.</li>
            </ol>
            {addressSummary}
            <div className="actions">
              <Button label="Geri" variant="secondary" onPress={() => setStep(1)} />
              <Button label="TV kurulumunu atla" variant="ghost" onPress={deferSetup} />
            </div>
          </Card>
          <SamsungTv status={status} refresh={refresh} onTestConfirmed={() => {
            if (update({ tvSetupDecision: "completed" })) close();
          }} />
        </>
      )}
    </section>
  );
}
