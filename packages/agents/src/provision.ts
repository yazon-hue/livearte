/**
 * One-off setup: create the Builder's Managed Agents environment and agent, then print the
 * IDs to store as Railway variables (BUILDER_AGENT_ID, BUILDER_ENVIRONMENT_ID).
 * Run again only to change the Builder's system prompt or tools: pnpm agents:provision
 */
import { provisionBuilder } from "./builder";

const ids = await provisionBuilder();
console.log("Set these as Railway variables on the worker:");
console.log(`BUILDER_AGENT_ID=${ids.agentId}`);
console.log(`BUILDER_ENVIRONMENT_ID=${ids.environmentId}`);
console.log(`(agent version ${ids.agentVersion})`);
