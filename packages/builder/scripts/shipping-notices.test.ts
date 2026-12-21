import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { buildShippingNotices } from "./shipping-notices.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

test("shipping notices bundle carries model, font, map, portrait and third-party software credits", async () => {
  const { fontLicense, notices } = await buildShippingNotices();
  const normalized = notices.replace(/\s+/g, " ");
  assert.match(fontLicense, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(fontLicense, /The DM Sans Project Authors/);

  const required = [
    // Models
    /Google GNM/,
    /google\/gnm-v4/,
    /almagro-\*\.glb/,
    /custom-man\.glb/,
    /Apache License Version 2\.0/,
    /Salvador Medina/,
    /MakeHuman and MPFB2/,
    /ProcThreeTree/,
    /Copyright \(c\) 2026 SamG-Coder/,
    // Font
    /SIL OPEN FONT LICENSE Version 1\.1/,
    /The DM Sans Project Authors/,
    // Maps and artwork
    /OpenStreetMap contributors/,
    /3DBAG/,
    /Bomen \(stamgegevens\) from Directie V&OR, Gemeente Amsterdam/,
    /https:\/\/api\.data\.amsterdam\.nl\/v1\/bomen\/stamgegevens\//,
    /openbaar, tenzij anders aangegeven \/ behoudens uitzonderingen/,
    /without a standard license URI/,
    /produced using Copernicus WorldDEM-30 © DLR e\.V\. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved\./,
    /The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30\./,
    /Regione Lazio Carta Tecnica Regionale Numerica \(CTRN\) 1:5\.000 DTM passo 5mt 2002-2003 \(CC BY 4\.0/,
    /eudem\/eudem_dem_5deg_n45e005\.tif/,
    /Generated using European Union's Copernicus Land Monitoring Service information/,
    /modified: filtered, smoothed, water-flattened, resampled/,
    /Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers/,
    /global GMTED2010 and SRTM terrain data courtesy of the U\.S\. Geological Survey/,
    /https:\/\/doi\.org\/10\.13127\/tinitaly\/1\.1/,
    /urn:p-lod:id:pompeii/,
    /SITAR Open Geoservices/,
    /dl-de\/zero-2\.0/,
    /CC BY 2\.5 AR/,
    /ancient-paintings\.ktx2/,
    /Achilles and Briseis by Sailko/,
    // Portraits
    /cast\.webp/,
    /AI-generated/,
    /2026-11-21/,
    // Runtime packages
    /Package License \(three\)/,
    /Package License \(react\)/,
    /Package License \(@base-ui\/react\)/,
    /@huggingface\/transformers/,
    /@mlc-ai\/web-llm/,
    /Basis Universal/,
    /wouter/,
  ];
  for (const pattern of required) {
    assert.match(normalized, pattern, `shipping notices missing ${pattern}`);
  }
  assert.doesNotMatch(normalized, /portal record omits version/);
  assert.doesNotMatch(notices, /\u2014/, "shipping notices contain no em dashes");
});

test("shipped city map attributions carry required Copernicus WorldDEM-30, AWS Terrain Tiles and TINITALY notices", async () => {
  const readAttr = async (city: string): Promise<string> => {
    const raw = await readFile(path.join(repoRoot, "packages/registry/cities", city, "map.json"), "utf8");
    return (JSON.parse(raw) as { attribution: string }).attribution;
  };

  const athens = await readAttr("athens");
  assert.match(
    athens,
    /produced using Copernicus WorldDEM-30 © DLR e\.V\. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved/,
  );
  assert.match(
    athens,
    /The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30/,
  );

  for (const rel of [
    "docs/cities/countryside.md",
    "packages/registry/cities/athens/README.md",
    "packages/builder/scripts/city-map-generate-athens.ts",
  ]) {
    const content = (await readFile(path.join(repoRoot, rel), "utf8")).replace(/\s+/g, " ");
    assert.match(
      content,
      /The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30/,
      `${rel} missing Copernicus WorldDEM-30 Article 6(c) liability notice`,
    );
  }

  const rome = await readAttr("rome");
  assert.match(rome, /Regione Lazio CTRN DTM 2002-2003 \(CC BY 4\.0\)/);

  const evian = await readAttr("evian");
  assert.match(evian, /OpenStreetMap contributors/);
  assert.match(evian, /AWS Terrain Tiles/);
  assert.match(evian, /eudem\/eudem_dem_5deg_n45e005\.tif/);
  assert.match(evian, /EU-DEM layers/);
  assert.match(evian, /Generated using European Union's Copernicus Land Monitoring Service information/);
  assert.match(evian, /modified: filtered, smoothed, water-flattened, resampled/);

  for (const rel of [
    "docs/cities/evian/sources.md",
    "packages/registry/cities/evian/README.md",
    "packages/builder/scripts/city-map-bake.ts",
  ]) {
    const content = (await readFile(path.join(repoRoot, rel), "utf8")).replace(/\s+/g, " ");
    assert.match(
      content,
      /Generated using European Union's Copernicus Land Monitoring Service information/,
      `${rel} missing Copernicus CLMS derivative notice`,
    );
    assert.match(
      content,
      /modified: filtered, smoothed, water-flattened, resampled/,
      `${rel} missing EU-DEM modification notice`,
    );
  }

  const pompeii = await readAttr("pompeii");
  assert.match(pompeii, /https:\/\/doi\.org\/10\.13127\/tinitaly\/1\.1/);
  assert.match(pompeii, /EU-DEM layers/);
  assert.match(pompeii, /U\.S\. Geological Survey/);
  assert.match(pompeii, /Sailko, CC BY-SA 3\.0/);
  assert.doesNotMatch(pompeii, /CC0/i);
});
