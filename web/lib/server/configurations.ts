import { MATERIALS } from "@/lib/domain/materials";
import { createConfigurationHandlers } from "./configuration-handlers";
import { createConfigurationRepository } from "./configuration-repository";
import { getDatabase } from "./database";

export const openConfigurations = async () => createConfigurationRepository(await getDatabase());

export const configurations = createConfigurationHandlers(openConfigurations, MATERIALS);
