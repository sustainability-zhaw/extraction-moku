import { gql, request } from "graphql-request";
import { setTimeout } from "node:timers/promises";
import config from "./config.js";
import { getLogger } from "./logger.js";
import mq from "./mq.js";

const logger = getLogger("importer");

async function queryExtractionLastRun() {
  const data = await request(
    `http://${config.dbHost}/graphql`,
    gql`
      query getExtractionLastRun($serviceId: String!) {
        getExtractionLastRun(serviceId: $serviceId) {
          lastRunAt
        }
      }
    `,
    {
      serviceId: "extraction-moku",
    }
  );
  return data?.getExtractionLastRun?.lastRunAt;
}

async function updateExtractionLastRun() {
  return request(
    `http://${config.dbHost}/graphql`,
    gql`
      mutation ($input: [AddExtractionLastRunInput!]!) {
        addExtractionLastRun(input: $input, upsert: true) {
          extractionLastRun {
            serviceId
            lastRunAt
          }
        }
      }
    `,
    {
      input: {
        serviceId: "extraction-moku",
        lastRunAt: Date.now() / 1000,
      },
    }
  );
}

async function getLastVisitDate() {
  const extractionLastRun = await queryExtractionLastRun();
  let extractionLastRunDate = new Date(extractionLastRun);
  extractionLastRunDate = isNaN(extractionLastRunDate) ? null : extractionLastRunDate;

  let lastVisitDate = null;

  if (extractionLastRunDate) {
    const pad = (n) => String(n).padStart(2, "0");
    const year = extractionLastRunDate.getFullYear();
    const month = pad(extractionLastRunDate.getMonth() + 1);
    const day = pad(extractionLastRunDate.getDate());
    const hours = pad(extractionLastRunDate.getHours());
    const minutes = pad(extractionLastRunDate.getMinutes());
    const seconds = pad(extractionLastRunDate.getSeconds());
    lastVisitDate = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  }

  return lastVisitDate;
}

async function fetchParameters() {
  return fetch(`https://${config.mokuApiHost}/apiExt/evento/moddescs/parameters`, {
    headers: { "x-api-key": config.mokuApiKey },
  }).then((response) => {
    if (response.status !== 200) throw new Error(`Parameters endpoint responded with status ${response.status}.`);
    return response.json();
  });
}

async function fetchModules({ tenantKeyword, semesterNumber, lastVisitDate }) {
  const url = new URL(`https://${config.mokuApiHost}/apiExt/evento/moddescs`);
  url.searchParams.set("tenantKeyword", tenantKeyword);
  url.searchParams.set("semesterNumber", semesterNumber);
  url.searchParams.set("withCourse", false);
  lastVisitDate && url.searchParams.set("lastVisitDate", lastVisitDate);

  return fetch(url, {
    headers: { "x-api-key": config.mokuApiKey },
  }).then((response) => {
    if (response.status !== 200) throw new Error(`Modules endpoint responded with status ${response.status}.`);
    return response.json();
  });
}

async function upsertModule(input) {
  await request(
    `http://${config.dbHost}/graphql`,
    gql`
      mutation ($input: [AddInfoObjectInput!]!) {
        addInfoObject(input: $input, upsert: true) {
          infoObject {
            link
          }
        }
      }
    `,
    {
      input,
    }
  );
}

function parseModuleId(moduleId) {
  const values = (moduleId ?? "").split(".");
  return {
    moduleId: moduleId,
    department: values[0]?.toUpperCase(),
    level: values[1],
    module: values[2],
    course: values[3],
    semester: values[4],
  };
}

async function importModules() {
  const { tenantKeywords, semesterNumbers } = await fetchParameters();
  const lastVisitDate = await getLastVisitDate();

  for (const tenantKeyword of tenantKeywords) {
    for (const semesterNumber of semesterNumbers) {
      logger.debug(`Fetching modules using parameters: ${JSON.stringify({ tenantKeyword, semesterNumber, lastVisitDate })}`);

      const modules = await fetchModules({ tenantKeyword, semesterNumber, lastVisitDate }).catch((err) => {
        logger.error(err);
        return [];
      });

      logger.debug(`Received ${modules.length} modules.`);

      for (const module of modules) {
        try {
          const { level, course, semester, department } = parseModuleId(module.baseData.moduleNumber);
          await upsertModule({
            link: module.publishedPdfUrlDe,
            category: { name: "modules" },
            language: "de",
            dateUpdate: Date.now() / 1000,
            title: module.baseData.moduleNameDe,
            abstract: module.moduleDescription?.textDe,
            departments: department ? [{ id: `department_${department}` }] : undefined,
            moduleId: module.baseData.moduleNumber,
            level: level,
            course: course,
            semester: semester,
            organizer: module.responsibility?.orgUnitDe,
            credits: module.baseData.ects.toString(),
          });
          await mq.publish("infoObject", { link: module.url });
        } catch (err) {
          logger.error(err);
        }
      }
    }
  }
  logger.info("Finished import.");
}

export async function run() {
  while (true) {
    try {
      await importModules();
      await updateExtractionLastRun();
    } catch (err) {
      logger.error(err);
    }

    logger.info(`Waiting for ${config.importInterval}s before the next run.`);
    await setTimeout(config.importInterval * 1000);
  }
}
