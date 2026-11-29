import React, { useState } from "react";
import HourlyComparison from "./HourlyComparison";
import { api, Field, Source, timeLabel, useText } from "./shared";

export default function Lab({ profile }) {
  const t = useText();
  const [room, setRoom] = useState({
    floor_area_m2: profile?.room_area_m2 ?? 12,
    ceiling_height_m: profile?.ceiling_m ?? 2.7,
    purifier_cadr_m3_h: profile?.purifier_cadr_m3h ?? 0,
    windows: "closed",
    outside: 100,
    useForecast: false,
    hours: 8,
  });
  const [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  function edit(key, v) {
    setRoom({ ...room, [key]: v });
    setResult(null);
    setError(false);
  }
  async function run(e) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    setError(false);
    const { outside, hours, useForecast, ...settings } = room;
    try {
      const forecast = useForecast
        ? await api(`/air/forecast?hours=${hours}`)
        : null;
      const outdoor = forecast
        ? forecast.hours.map((hour) => hour.pm25_ug_m3)
        : Array(hours).fill(outside);
      if (outdoor.length !== hours || !outdoor.every(Number.isFinite)) {
        setError("incomplete");
        return;
      }
      const estimate = await api("/simulate/indoor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, outdoor_pm25_ug_m3: outdoor }),
      });
      setResult({ ...estimate, forecast });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h1>{t("Indoor Air Lab", "घर की हवा की लैब")}</h1>
      <p>
        {t(
          "Compare your settings with the same room closed and unfiltered. Use one outdoor concentration or the hourly Delhi forecast.",
          "अपनी सेटिंग की तुलना उसी बंद कमरे से करें जिसमें फ़िल्टर नहीं है। बाहर के लिए एक सांद्रता मान या दिल्ली का घंटेवार पूर्वानुमान चुनें।",
        )}
      </p>
      <form onSubmit={run}>
        <fieldset disabled={busy}>
          <legend>{t("Room scenario", "कमरे की स्थिति")}</legend>
          <label>
            <input
              type="checkbox"
              checked={room.useForecast}
              onChange={(e) => edit("useForecast", e.target.checked)}
            />
            {t(
              "Use hourly Delhi forecast",
              "दिल्ली का घंटेवार पूर्वानुमान इस्तेमाल करें",
            )}
          </label>
          <div className="grid">
            {[
              [
                "floor_area_m2",
                t("Room area (m²)", "कमरे का क्षेत्रफल (m²)"),
                1,
                1000,
              ],
              [
                "ceiling_height_m",
                t("Ceiling height (m)", "छत की ऊँचाई (m)"),
                1,
                15,
              ],
              [
                "purifier_cadr_m3_h",
                t("Purifier CADR (m³/h)", "प्यूरिफ़ायर CADR (m³/h)"),
                0,
                10000,
              ],
              [
                "outside",
                t("Outdoor PM2.5 (µg/m³)", "बाहर का PM2.5 (µg/m³)"),
                0,
                10000,
              ],
              ["hours", t("Duration (hours)", "अवधि (घंटे)"), 1, 48],
            ]
              .filter(([key]) => key !== "outside" || !room.useForecast)
              .map(([key, label, min, max]) => (
                <Field key={key} title={label}>
                  <input
                    required
                    type="number"
                    min={min}
                    max={max}
                    step={key === "hours" ? 1 : "any"}
                    value={room[key]}
                    onChange={(e) =>
                      edit(
                        key,
                        e.target.value === "" ? "" : Number(e.target.value),
                      )
                    }
                  />
                </Field>
              ))}
            <Field title={t("Windows", "खिड़कियाँ")}>
              <select
                value={room.windows}
                onChange={(e) => edit("windows", e.target.value)}
              >
                <option value="closed">{t("Closed", "बंद")}</option>
                <option value="open">{t("Open", "खुली")}</option>
              </select>
            </Field>
          </div>
          <Field
            title={t(
              "Try purifier or DIY filter CADR (m³/h)",
              "प्यूरिफ़ायर या DIY फ़िल्टर की CADR आज़माएँ (m³/h)",
            )}
          >
            <input
              type="range"
              min="0"
              max={Math.max(600, room.purifier_cadr_m3_h)}
              step="1"
              onPointerUp={(e) => e.currentTarget.form.requestSubmit()}
              onKeyUp={(e) => {
                if (
                  [
                    "ArrowLeft",
                    "ArrowRight",
                    "ArrowUp",
                    "ArrowDown",
                    "Home",
                    "End",
                  ].includes(e.key)
                )
                  e.currentTarget.form.requestSubmit();
              }}
              value={room.purifier_cadr_m3_h || 0}
              onChange={(e) =>
                edit("purifier_cadr_m3_h", Number(e.target.value))
              }
            />
          </Field>
          <small>
            {t(
              "Use the measured CADR for your filter and fan setting.",
              "अपने फ़िल्टर और पंखे की सेटिंग के लिए मापी गई CADR भरें।",
            )}{" "}
            <a href="https://www.epa.gov/air-research/research-diy-air-cleaners-reduce-wildfire-smoke-indoors">
              {t("EPA DIY filter guide", "EPA की DIY फ़िल्टर गाइड")}
            </a>
          </small>
          <button className="primary">
            {t("Compare settings", "तुलना करें")}
          </button>
        </fieldset>
      </form>
      {error && (
        <p role="alert">
          {error === "incomplete"
            ? t(
                "Some forecast hours are missing. Shorten the duration or enter an outdoor concentration.",
                "कुछ घंटों का पूर्वानुमान उपलब्ध नहीं है। अवधि घटाएँ या बाहर का सांद्रता मान भरें।",
              )
            : t(
                "Simulation unavailable. Try again.",
                "सिमुलेशन उपलब्ध नहीं है। फिर कोशिश करें।",
              )}
        </p>
      )}
      {result && (
        <section className="panel" role="status">
          <h2>{t("Estimated inhaled PM2.5", "साँस में गया अनुमानित PM2.5")}</h2>
          <p>
            {t("Selected settings", "चुनी गई सेटिंग")} ·{" "}
            {result.selected.inhaled_pm25_ug.toPrecision(2)} µg
          </p>
          <p>
            {t("Closed, unfiltered room", "बंद कमरा, बिना फ़िल्टर")} ·{" "}
            {result.baseline_closed_no_purifier.inhaled_pm25_ug.toPrecision(2)}{" "}
            µg
          </p>
          {result.forecast && (
            <>
              <Source data={result.forecast} />
              <p>
                {t(
                  "Lowest outdoor PM2.5 in this forecast window",
                  "इस अवधि में बाहर का सबसे कम अनुमानित PM2.5",
                )}{" "}
                ·{" "}
                {timeLabel(
                  result.forecast.lowest_hour.timestamp,
                  t("en", "hi"),
                )}{" "}
                IST · {result.forecast.lowest_hour.pm25_ug_m3} µg/m³
              </p>
            </>
          )}
          <DoseDifference percent={result.reduction_percent} />
          <small>
            {t(
              "Illustrative model of one well-mixed room. Cooking and other indoor sources are excluded.",
              "यह एक कमरे का उदाहरण मॉडल है जिसमें हवा पूरी तरह मिली हुई है। खाना पकाने और अन्य अंदरूनी स्रोतों को छोड़ दिया गया है।",
            )}
          </small>
          <HourlyComparison result={result} />
          <ModelAssumptions result={result} />
          <PurifierSizing result={result} />
        </section>
      )}
    </section>
  );
}

export function DoseDifference({ percent }) {
  const t = useText();
  if (percent === null || percent === 0) {
    return (
      <p>
        {t(
          "Both scenarios have the same estimated dose.",
          "दोनों स्थितियों में अनुमानित मात्रा समान है।",
        )}
      </p>
    );
  }
  const amount = Math.abs(percent).toLocaleString(t("en-IN", "hi-IN"), {
    maximumSignificantDigits: 2,
  });
  return (
    <p>
      {percent > 0
        ? t(
            `About ${amount}% less inhaled PM2.5 than in the closed, unfiltered room.`,
            `बंद, बिना फ़िल्टर वाले कमरे की तुलना में साँस में लगभग ${amount}% कम PM2.5।`,
          )
        : t(
            `About ${amount}% more inhaled PM2.5 than in the closed, unfiltered room.`,
            `बंद, बिना फ़िल्टर वाले कमरे की तुलना में साँस में लगभग ${amount}% अधिक PM2.5।`,
          )}
    </p>
  );
}

function PurifierSizing({ result }) {
  const t = useText();
  const format = (value) =>
    value.toLocaleString(t("en-IN", "hi-IN"), {
      maximumSignificantDigits: 3,
    });
  const volume = format(result.room_volume_m3);
  const target = format(result.assumptions.target_clean_air_changes_h);
  const cadr = format(result.cadr_for_target_m3_h);
  return (
    <section>
      <h3>{t("Purifier sizing", "प्यूरिफ़ायर की क्षमता")}</h3>
      <p>
        {t(
          `For a room of ${volume} m³, the model target of ${target} clean air changes per hour requires a clean air delivery rate (CADR) of about ${cadr} m³/h.`,
          `${volume} m³ के कमरे में हर घंटे ${target} बार कमरे के आयतन जितनी हवा साफ़ करने के लिए लगभग ${cadr} m³/h की स्वच्छ वायु आपूर्ति दर (CADR) चाहिए।`,
        )}
      </p>
    </section>
  );
}

function ModelAssumptions({ result }) {
  const t = useText();
  const room = result.assumptions;
  const rows = [
    [
      t("Room dimensions", "कमरे का आकार"),
      `${room.floor_area_m2} m² × ${room.ceiling_height_m} m`,
    ],
    [
      t("Windows", "खिड़कियाँ"),
      room.windows === "open" ? t("Open", "खुली") : t("Closed", "बंद"),
    ],
    [t("Purifier CADR", "प्यूरिफ़ायर CADR"), `${room.purifier_cadr_m3_h} m³/h`],
    [
      t("Outdoor PM2.5", "बाहर का PM2.5"),
      result.forecast
        ? `${room.outdoor_pm25_ug_m3.join(", ")} µg/m³`
        : `${room.outdoor_pm25_ug_m3[0]} µg/m³ × ${room.outdoor_pm25_ug_m3.length} h`,
    ],
    [
      t("Particle penetration fraction", "अंदर आने वाले कणों का अंश"),
      room.penetration_fraction,
    ],
    [
      t(
        "Air changes per hour (closed / open)",
        "प्रति घंटे हवा का बदलाव (बंद / खुली खिड़कियाँ)",
      ),
      `${room.closed_air_changes_h} / ${room.open_air_changes_h}`,
    ],
    [
      t("Particle deposition rate", "कणों के जमने की दर"),
      `${room.deposition_rate_h} /h`,
    ],
    [
      t("Breathing rate", "साँस लेने की दर"),
      `${room.breathing_rate_m3_h} m³/h`,
    ],
  ];
  return (
    <details>
      <summary>{t("Model assumptions", "मॉडल की मान्यताएँ")}</summary>
      <p>
        {t(
          "The model assumes the room reaches equilibrium each hour. Air exchange, particle deposition and breathing rates are illustrative.",
          "मॉडल मानता है कि हर घंटे कमरे में कणों की सांद्रता संतुलन पर पहुँचती है। हवा के बदलाव, कणों के जमने और साँस लेने की दरें उदाहरण के लिए हैं।",
        )}
      </p>
      <dl>
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      <a href={result.method_url}>
        {t("EPA model reference", "EPA मॉडल संदर्भ")}
      </a>
    </details>
  );
}
