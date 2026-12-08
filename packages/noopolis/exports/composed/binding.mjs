// Public composed-project binding for a Noopolis export. Referenced by the Simfile's world_sidecar.binding.
import { realpath } from "node:fs/promises";
import path from "node:path";

import { stageComposedProject } from "./stage.mjs";
import {
  evidenceArtifacts,
  loadKernel,
  readRunMeta,
  replayAdapter,
  serviceContract,
  simfileModule,
  simfileRoot,
  worldInstanceId,
} from "./binding-world.mjs";

const { createComposedProjectBinding } = await simfileModule("compose");
const {
  createWorldSidecarAuthoringBinding,
  prepareAuthoredWorldSidecarBundle,
  WORLD_DECISION_CLAIM_CAPABILITY,
  worldReadinessHashes,
  worldReadinessIdentity,
} = await simfileModule("world-artifact");

const credentialFor = ({ actor }) => ({
  bytes: 32,
  env: `SIMFILE_WORLD_TOKEN_${actor.toUpperCase().replaceAll("-", "_")}`,
  kind: "generated-token",
  name: `${actor}_world_token`,
});

export const composedProjectBinding = createComposedProjectBinding({
  async prepareComposedProject(input) {
    if (simfileRoot === undefined) {
      throw new TypeError("noopolis world needs the simfile package root (set SIMFILE_PACKAGE_ROOT)");
    }
    const projectRoot = path.dirname(await realpath(input.simfile_path));
    const { participants, terminalTick } = await readRunMeta(projectRoot);
    const { composer, root: sourceRoot, simfilePath } = await stageComposedProject({
      projectRoot, runId: input.run_id, simfileRoot,
    });
    let kernel;
    const authored = await prepareAuthoredWorldSidecarBundle({
      binding: createWorldSidecarAuthoringBinding({
        composer: { entry_point: composer },
        dependency_root: sourceRoot,
        evidence_root: input.evidence_root,
        network: { dns_alias: "world", internal_port: input.internal_port },
        secrets: {
          declarations: participants.map(({ actor, member }) => ({
            name: `${actor}_world_token`,
            principal: `agent:${member}`,
            scope: "world",
          })),
          root: input.secret_root,
        },
        service_contract: serviceContract,
        simfile_path: simfilePath,
        source_root: sourceRoot,
      }),
      async create_composer_settings(context) {
        kernel = await loadKernel(simfilePath, input.run_id, input.seed, participants);
        if (kernel.session.buildReceipt.receiptSha256 !== context.provider.receipt.receiptSha256) {
          throw new Error("noopolis world provider receipt drift");
        }
        return {
          defines: {
            __BUILD_RECEIPT__: JSON.stringify(context.provider.receipt),
            __EVIDENCE_ROOT__: JSON.stringify(input.evidence_root),
            __PARTICIPANTS__: JSON.stringify(participants),
            __PROVIDER_CONFIG__: JSON.stringify(context.provider.config),
            __PROVIDER_PROVENANCE__: JSON.stringify(kernel.session.provenance),
            __RUN_ID__: JSON.stringify(input.run_id),
            __SEED__: JSON.stringify(input.seed),
            __SIM_SECONDS_PER_TICK__: JSON.stringify(kernel.checkpoint.dynamics.sim_seconds_per_tick),
            __TERMINAL_TICK__: JSON.stringify(terminalTick),
            __WORLD__: JSON.stringify(kernel.world),
            __WORLD_INSTANCE_ID__: JSON.stringify(worldInstanceId),
          },
          identity: {
            build_receipt: context.provider.receipt,
            configuration: context.provider.config,
            provider_provenance: kernel.session.provenance,
          },
        };
      },
    });
    if (kernel === undefined || kernel.runtimeInput.capabilityManifests.length !== participants.length) {
      throw new Error("noopolis world capability preparation is incomplete");
    }
    const identity = worldReadinessIdentity(kernel.checkpoint);
    const hashes = worldReadinessHashes(kernel.checkpoint);
    const manifestByPrincipal = new Map(kernel.runtimeInput.capabilityManifests.map(
      (artifact) => [artifact.manifest.holder.principal, artifact.manifest],
    ));
    return {
      base_image_config_digest: input.base_image_config_digest,
      bundle: authored.bundle,
      credentials: participants.map(credentialFor),
      evidence_artifacts: evidenceArtifacts,
      platform: input.platform,
      readiness_expectation: {
        artifact_digest: authored.bundle.manifest.artifact.service_digest,
        bundle_digest: authored.bundle.manifest.digest,
        capabilities: [{
          identity: WORLD_DECISION_CLAIM_CAPABILITY,
          manifest_digest: identity.capability_manifest_digests[0],
        }],
        capability_manifest_digests: identity.capability_manifest_digests,
        mechanics_sha256: hashes.mechanics,
        normalized_checkpoint_sha256: hashes.normalized_checkpoint,
        run_id: identity.run_id,
        world_instance_id: identity.world_instance_id,
      },
      replay_adapter: replayAdapter({
        participants, run_id: input.run_id, seed: input.seed,
        simfile_path: simfilePath, terminal_tick: terminalTick,
      }),
      secret_bindings: participants.map(({ actor }) => ({
        credential_name: `${actor}_world_token`,
        name: `${actor}_world_token`,
        scope: "world",
      })),
      terminal_tick: terminalTick,
      world_members: participants.map(({ actor, member }) => ({
        capability_manifest: manifestByPrincipal.get(`agent:${member}`),
        id: member,
        principal_id: `agent:${member}`,
        token_credential_name: `${actor}_world_token`,
      })),
    };
  },
});
