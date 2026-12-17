import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { ImpactRegionDetail, RegionalImpactsResponse } from "../types/enso";

export async function generateRegionalPdfReport(
  region: ImpactRegionDetail,
  atlasData: RegionalImpactsResponse,
  mapElementId: string,
  chartsElementId: string
): Promise<string> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;

  const now = new Date();
  const stampFile = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "_",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
  ].join("");

  // ---------------------------------------------------------------------------
  // PAGE 1: EXECUTIVE SUMMARY + RIDGE FORECAST + MAP SNAPSHOT
  // ---------------------------------------------------------------------------
  doc.setFillColor(91, 77, 255);
  doc.rect(0, 0, pageW, 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("GRIM // EL NINO REGIONAL IMPACT REPORT", margin, 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(
    `Generated: ${atlasData.fetched_at_ist} (${atlasData.fetched_at_utc})  |  Provenance: ${atlasData.data_provenance.toUpperCase()}`,
    margin,
    18
  );

  // Executive Summary Cards
  doc.setTextColor(30, 36, 51);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`Target Sector: ${region.name}`, margin, 34);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${region.countryOrBasin} | Coordinates: ${region.lat.toFixed(1)} deg, ${region.lon.toFixed(1)} deg`,
    margin,
    40
  );

  const ridge = atlasData.ridge_prediction;
  autoTable(doc, {
    startY: 45,
    margin: { left: margin, right: margin },
    theme: "grid",
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 36, 51], fontStyle: "bold", fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 36, 51] },
    head: [["Global / ML Telemetry", "Value", "Regional Exposure Metric", "Value"]],
    body: [
      [
        "Latest Observed ONI",
        `${atlasData.latest_oni_c >= 0 ? "+" : ""}${atlasData.latest_oni_c.toFixed(2)} °C (${atlasData.latest_month})`,
        "Exposed Population",
        `${region.affectedPopulationM} Million`,
      ],
      [
        "Ridge 1M ONI Forecast",
        `${ridge.predicted_oni_next_month >= 0 ? "+" : ""}${ridge.predicted_oni_next_month.toFixed(4)} °C (${ridge.predicted_phase})`,
        "Exposed Area / Veg Loss",
        `${region.areaMha} M ha / ${region.vegetationLossPct}%`,
      ],
      [
        "Ridge Benchmark Fidelity",
        "Val MAE 0.0783 °C | Test MAE 0.0939 °C | R2 0.9827",
        "Crop Yield / Est. Loss",
        `${region.cropYieldLossPct}% (${region.cropYieldRisk}) / $${region.estimatedLossUsdB}B`,
      ],
      [
        "Current Weather Telemetry",
        `${region.currentWeather.tempC} °C (${region.tempAnomalyC >= 0 ? "+" : ""}${region.tempAnomalyC} °C), Rain ${region.precipAnomalyPct >= 0 ? "+" : ""}${region.precipAnomalyPct}%`,
        "Drought SPI / Flood / Fire",
        `${region.droughtIndex} / ${region.floodRisk} / ${region.wildfireRisk}`,
      ],
    ],
  });

  let cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Capture live 3D relief map snapshot cleanly on #FFFFFF background
  const mapEl = document.getElementById(mapElementId);
  if (mapEl) {
    try {
      const mapCanvas = await html2canvas(mapEl, {
        backgroundColor: "#FFFFFF",
        scale: 1.5,
        useCORS: true,
        logging: false,
        onclone: (clonedDoc) => {
          const xf = clonedDoc.querySelector("[data-relief-transform='true']") as HTMLElement | null;
          if (xf) {
            xf.style.transform = "none";
          }
        },
      });
      const mapImg = mapCanvas.toDataURL("image/png");
      const imgW = pageW - margin * 2;
      const imgH = Math.min(92, (mapCanvas.height / mapCanvas.width) * imgW);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(30, 36, 51);
      doc.text("3D Topographic Impact Atlas Snapshot", margin, cursorY);
      doc.addImage(mapImg, "PNG", margin, cursorY + 3, imgW, imgH);
      cursorY += imgH + 9;
    } catch {
      // Proceed cleanly if canvas capture fails
    }
  }

  // Regional Mechanisms & Historical Analogues
  if (cursorY < pageH - 42) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(91, 77, 255);
    doc.text("ENSO Teleconnection Mechanism & Historical Analogues", margin, cursorY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const wrappedMechanism = doc.splitTextToSize(
      `${region.effectsSummary} Analogues: ${region.historicalAnalogues.join(" | ")}.`,
      pageW - margin * 2
    );
    doc.text(wrappedMechanism, margin, cursorY + 5);
  }

  // ---------------------------------------------------------------------------
  // PAGE 2: FORECAST CHARTS, AFFECTED CROPS TABLE & PRECAUTIONS
  // ---------------------------------------------------------------------------
  doc.addPage();
  doc.setFillColor(248, 250, 252);
  doc.rect(0, 0, pageW, 18, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(30, 36, 51);
  doc.text(`${region.name} — Weather, Vegetation & Economic Loss Analytics`, margin, 11.5);

  let p2Y = 24;
  const chartsEl = document.getElementById(chartsElementId);
  if (chartsEl) {
    try {
      const chartsCanvas = await html2canvas(chartsEl, {
        backgroundColor: "#FFFFFF",
        scale: 1.7,
        useCORS: true,
        logging: false,
      });
      const chartsImg = chartsCanvas.toDataURL("image/png");
      const cW = pageW - margin * 2;
      const cH = Math.min(82, (chartsCanvas.height / chartsCanvas.width) * cW);
      doc.addImage(chartsImg, "PNG", margin, p2Y, cW, cH);
      p2Y += cH + 6;
    } catch {
      // Fallback: continue to structured tables
    }
  }

  // Affected Crops & Economic Loss Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(30, 36, 51);
  doc.text("Affected Crops & Economic Loss Breakdown", margin, p2Y);

  autoTable(doc, {
    startY: p2Y + 3,
    margin: { left: margin, right: margin },
    theme: "striped",
    headStyles: { fillColor: [91, 77, 255], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 36, 51] },
    head: [["Crop / Sector", "Exposed Area (M ha)", "Yield Delta (%)", "Est. Loss ($M USD)", "Risk"]],
    body: region.affectedCrops.map((c) => [
      c.crop,
      String(c.areaMha),
      `${c.yieldImpactPct >= 0 ? "+" : ""}${c.yieldImpactPct}%`,
      `$${c.economicLossMUsd}M`,
      c.riskLevel,
    ]),
  });

  const afterCropsY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Precautions & Adaptation Measures
  let precStartY = afterCropsY;
  if (precStartY > pageH - 55) {
    doc.addPage();
    precStartY = 20;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(16, 185, 129);
  doc.text("Actionable Precautions & Adaptation Measures", margin, precStartY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  let precY = precStartY + 5;
  region.precautions.forEach((item, idx) => {
    const lines = doc.splitTextToSize(`${idx + 1}. ${item}`, pageW - margin * 2);
    doc.text(lines, margin, precY);
    precY += lines.length * 4.5 + 1.5;
  });

  // Caveats Box
  if (precY + 26 > pageH - 14) {
    doc.addPage();
    precY = 18;
  }
  doc.setFillColor(255, 247, 237);
  doc.rect(margin, precY + 2, pageW - margin * 2, 22, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(180, 83, 9);
  doc.text("Scientific Uncertainties & Caveats", margin + 3, precY + 7);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(120, 53, 15);
  const cavLines = doc.splitTextToSize(
    `${ridge.confidence_note} Regional rainfall outcomes are statistical/non-deterministic and modulated by the Indian Ocean Dipole (IOD), MJO, and recent decadal variability.`,
    pageW - margin * 2 - 6
  );
  doc.text(cavLines, margin + 3, precY + 12);

  // Page numbers & provenance footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `GRIM Climate-ML Platform | Sources: NOAA CPC/PSL, Ridge 1M (ridge_1m.joblib), OpenRouter Tool Agent | Page ${p} of ${totalPages}`,
      margin,
      pageH - 7
    );
  }

  const safeSlug = region.shortName.replace(/[^A-Za-z0-9]+/g, "_");
  const filename = `GRIM_ElNino_Impact_Report_${safeSlug}_${stampFile}.pdf`;
  doc.save(filename);
  return filename;
}
