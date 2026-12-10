import { proxyProductionApi, type ProductionApiEnvironment } from "../../../deploy/production/apiProxy";
interface PagesContext { request: Request; env: ProductionApiEnvironment; }
export function onRequest(context: PagesContext): Promise<Response> {
  return proxyProductionApi(context.request, context.env);
}
