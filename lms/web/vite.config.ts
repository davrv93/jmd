/**
 * This is the base config for vite.
 * When building, the adapter config is used which loads this file and extends it.
 */
import { defineConfig, type Plugin, type UserConfig } from "vite";
import { qwikVite } from "@builder.io/qwik/optimizer";
import { qwikCity } from "@builder.io/qwik-city/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import pkg from "./package.json";

type PkgDep = Record<string, string>;
const { dependencies = {}, devDependencies = {} } = pkg as any as {
  dependencies: PkgDep;
  devDependencies: PkgDep;
  [key: string]: unknown;
};
errorOnDuplicatesPkgDeps(devDependencies, dependencies);

/**
 * Qwik City pide por adelantado los datos y el código de cada enlace en cuanto aparece en pantalla: «Mis cursos» hacía más de
 * cien peticiones de más. Con este cambio lo pide al pasar el puntero, al enfocar o al tocar el enlace.
 */
function enlacesSinPrecarga(): Plugin {
  const buscar = "if (!isDev && anchorRef.value) {\n      handlePrefetch?.(void 0, anchorRef.value);\n    }";
  // Los del menú principal sí, con el navegador libre: son cuatro y en el celular no hay puntero que avise.
  const soloMenu = `if (!isDev && anchorRef.value?.closest(".nav")) {
      const el = anchorRef.value;
      (globalThis.requestIdleCallback ?? setTimeout)(() => handlePrefetch?.(void 0, el));
    }`;
  return {
    name: "enlaces-sin-precarga",
    enforce: "pre",
    transform(code, id) {
      if (!/qwik-city[\\/]lib[\\/]index\.qwik\.mjs$/.test(id.split("?")[0])) return;
      if (!code.includes(buscar)) throw new Error("enlaces-sin-precarga: cambió el componente Link de Qwik City; revisa vite.config.ts");
      return { code: code.replace(buscar, soloMenu), map: null };
    },
  };
}

/**
 * Junta el código por página. Qwik parte cada función en su archivo y una lección pedía unos 125; así son unos pocos:
 * lo común a todas las páginas, lo de cada ruta y lo de cada componente grande.
 */
const COMUN = /\/src\/(root|routes\/layout|components\/(icon|ui|help-tip|portada|live-entrada|router-head\/router-head)|lib\/(api|session|url|help|kolb|marca|copia|movimiento|live))\.tsx?/;
function grupo(ruta: string): string | undefined {
  const id = ruta.replace(/\\/g, "/");
  if (COMUN.test(id) || id.includes("/qwik-city/lib/") || id.includes("@qwik-city-plan")) return "comun";
  if (/\/src\/components\/(tutor|mascota-arpa)\.tsx/.test(id)) return "mime";
  const c = /\/src\/components\/([\w-]+)\.tsx/.exec(id);
  if (c) return `c-${c[1]}`;
  const r = /\/src\/routes\/(.*?)\/(index|layout)\.tsx/.exec(id);
  if (r) return `r-${r[1].replace(/[^\w-]+/g, "-")}`;
}

/**
 * Note that Vite normally starts from `index.html` but the qwikCity plugin makes start at `src/entry.ssr.tsx` instead.
 */
export default defineConfig(({ isSsrBuild }): UserConfig => {
  return {
    plugins: [enlacesSinPrecarga(), qwikCity(), qwikVite(), tsconfigPaths({ root: "." })],
    // Solo el código del navegador: el que arma las páginas no se descarga.
    build: isSsrBuild ? {} : { rollupOptions: { output: { manualChunks: grupo } } },
    // This tells Vite which dependencies to pre-build in dev mode.
    optimizeDeps: {
      // Put problematic deps that break bundling here, mostly those with binaries.
      // For example ['better-sqlite3'] if you use that in server functions.
      exclude: [],
    },

    /**
     * This is an advanced setting. It improves the bundling of your server code. To use it, make sure you understand when your consumed packages are dependencies or dev dependencies. (otherwise things will break in production)
     */
    // ssr:
    //   command === "build" && mode === "production"
    //     ? {
    //         // All dev dependencies should be bundled in the server build
    //         noExternal: Object.keys(devDependencies),
    //         // Anything marked as a dependency will not be bundled
    //         // These should only be production binary deps (including deps of deps), CLI deps, and their module graph
    //         // If a dep-of-dep needs to be external, add it here
    //         // For example, if something uses `bcrypt` but you don't have it as a dep, you can write
    //         // external: [...Object.keys(dependencies), 'bcrypt']
    //         external: Object.keys(dependencies),
    //       }
    //     : undefined,

    server: {
      // En desarrollo (`npm run dev`) el backend Go corre aparte en :8080.
      proxy: {
        "/api": process.env.LMS_API || "http://localhost:8080",
        "/auth": process.env.LMS_API || "http://localhost:8080",
      },
      headers: {
        // Don't cache the server response in dev mode
        "Cache-Control": "public, max-age=0",
      },
    },
    preview: {
      headers: {
        // Do cache the server response in preview (non-adapter production build)
        "Cache-Control": "public, max-age=600",
      },
    },
  };
});

// *** utils ***

/**
 * Function to identify duplicate dependencies and throw an error
 * @param {Object} devDependencies - List of development dependencies
 * @param {Object} dependencies - List of production dependencies
 */
function errorOnDuplicatesPkgDeps(
  devDependencies: PkgDep,
  dependencies: PkgDep,
) {
  let msg = "";
  // Create an array 'duplicateDeps' by filtering devDependencies.
  // If a dependency also exists in dependencies, it is considered a duplicate.
  const duplicateDeps = Object.keys(devDependencies).filter(
    (dep) => dependencies[dep],
  );

  // include any known qwik packages
  const qwikPkg = Object.keys(dependencies).filter((value) =>
    /qwik/i.test(value),
  );

  // any errors for missing "qwik-city-plan"
  // [PLUGIN_ERROR]: Invalid module "@qwik-city-plan" is not a valid package
  msg = `Move qwik packages ${qwikPkg.join(", ")} to devDependencies`;

  if (qwikPkg.length > 0) {
    throw new Error(msg);
  }

  // Format the error message with the duplicates list.
  // The `join` function is used to represent the elements of the 'duplicateDeps' array as a comma-separated string.
  msg = `
    Warning: The dependency "${duplicateDeps.join(", ")}" is listed in both "devDependencies" and "dependencies".
    Please move the duplicated dependencies to "devDependencies" only and remove it from "dependencies"
  `;

  // Throw an error with the constructed message.
  if (duplicateDeps.length > 0) {
    throw new Error(msg);
  }
}
