import { cityEnvironment, type Society } from "@noopolis/model";

// Whether a design has a session to play at all: a cheap check the dock makes before compiling it.
export const hasSession = (project: Society): boolean =>
  !!project.people.length || !!project.worldFiles?.["Simfile"] || !!cityEnvironment(project) || !!project.population || !!project.populationSettings;

/** Whether a design has a crowd (a population) and something else to play without it: its city, transit and agents
 *  compile in a fraction of the crowd's time, so the page can play them first. */
export const crowdCompilesLater = (project: Society): boolean =>
  (project.population !== undefined || project.populationSettings !== undefined)
  && (!!project.people.length || !!project.worldFiles?.["Simfile"] || !!cityEnvironment(project));
