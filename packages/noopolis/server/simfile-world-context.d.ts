// The composed host supplies these optional fields. simfile 0.0.3 predates their
// declaration. Keep the base provider contract from the package for every other field.
import "simfile/dynamics";
declare module "simfile/dynamics" {
  interface DynamicsStepInput {
    readonly world_context?: {
      occupancy: Record<string, string[]>;
      variables: Record<string, number>;
      sim_time: number;
    };
  }
  interface DynamicsProviderStepResult {
    variable_updates?: Record<string, number>;
  }
}
