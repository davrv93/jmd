/**
 * WHAT IS THIS FILE?
 *
 * SSR entry point, in all cases the application is rendered outside the browser, this
 * entry point will be the common one.
 *
 * - Server (express, cloudflare...)
 * - npm run start
 * - npm run preview
 * - npm run build
 *
 */
import {
  renderToStream,
  type RenderToStreamOptions,
} from "@builder.io/qwik/server";
import Root from "./root";

export default function (opts: RenderToStreamOptions) {
  return renderToStream(<Root />, {
    ...opts,
    // El HTML ya anuncia los archivos que la página va a usar: bajan junto con ella y no uno detrás de otro.
    preloader: { ssrPreloads: 12, ssrPreloadProbability: 0.3, maxIdlePreloads: 12 },
    // Use container attributes to set attributes on the html tag.
    containerAttributes: {
      lang: "es",
      ...opts.containerAttributes,
    },
    serverData: {
      ...opts.serverData,
    },
  });
}
