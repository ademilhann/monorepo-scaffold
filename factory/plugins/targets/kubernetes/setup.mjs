import { checkFilled, checkName } from "../../../lib/checks.mjs";
import { probe } from "../../../lib/probe.mjs";
import { GROUP } from "../../../lib/steps/services.mjs";
import { doneWhen, listOf, missing } from "../../../lib/steps/state.mjs";

export const PREPARED_BY = "bootstrap";
export const tokenChecks = {};

export const ask = async (prompt, machine, product) => {
  const auth = await prompt.chooseOne(
    "Way into the cluster",
    [
      { value: "digitalocean", label: "DigitalOcean Kubernetes, with an API token" },
      { value: "kubeconfig", label: "Any cluster, with a kubeconfig" },
    ],
    machine.clusters.length > 0 ? "digitalocean" : "kubeconfig",
    { help: "How the release on GitHub signs in to your cluster. A kubeconfig is the file kubectl uses." },
  );
  const cluster = auth === "digitalocean" && {
    cluster: await prompt.ask("Name of the cluster", {
      fallback: machine.clusters[0],
      check: checkFilled,
      help: "As it is written on the Kubernetes page of DigitalOcean.",
    }),
  };
  const domain = await prompt.ask("Domain", {
    help: "The domain you own, like example.com. Every unit gets an address under it, such as shop-api.example.com. Empty: nothing is reachable from outside yet.",
  });
  const ingress = domain && {
    ingress_class: await prompt.ask("Ingress class", {
      fallback: "nginx",
      help: "The part of the cluster that lets traffic in. nginx is the usual one; kubectl get ingressclass shows yours.",
    }),
    cluster_issuer: await prompt.ask("Certificate issuer", {
      help: "Name of the cert-manager ClusterIssuer that makes the https certificates, often letsencrypt. Empty: you take care of https yourself.",
    }),
  };
  const namespace = await prompt.ask("Namespace", {
    fallback: product.name,
    check: checkName,
    help: "The folder inside the cluster that keeps this product apart from everything else. A later step creates it.",
  });
  return { provider: "kubernetes", auth, ...cluster, namespace, domain, ...ingress };
};

const connect = async ({ facts, memory, prompt, run }) => {
  const [target] = Object.values(facts.config.targets).filter(({ provider }) => provider === "kubernetes");
  if (target.auth === "digitalocean") {
    prompt.tell(`doctl adds ${target.cluster} to the clusters kubectl knows.\n`);
    if (!(await probe("doctl", ["account", "get"])).ok) run("doctl", ["auth", "init"]);
    if (!run("doctl", ["kubernetes", "cluster", "kubeconfig", "save", target.cluster])) {
      throw new Error("doctl could not reach the cluster. Install it from https://docs.digitalocean.com/reference/doctl and look at the name of the cluster in factory.yml.");
    }
    memory.confirm("context", (await probe("kubectl", ["config", "current-context"])).text);
    return;
  }
  const contexts = (await probe("kubectl", ["config", "get-contexts", "-o", "name"])).text.split("\n").filter(Boolean);
  if (contexts.length === 0) throw new Error("kubectl knows no cluster on this machine. Put the kubeconfig of your cluster into ~/.kube/config and come back.");
  const context = await prompt.chooseOne("Cluster of this product", contexts.map((value) => ({ value, label: value })), facts.cluster.context, {
    help: "The clusters kubectl knows on this machine. The next steps create things in the one you choose.",
  });
  run("kubectl", ["config", "use-context", context]);
  memory.confirm("context", context);
};

const bootstrap = async ({ facts, prompt, run }, spaces) => {
  prompt.tell(`Creates the namespace ${spaces.join(", ")} and the login that fetches your images, in the cluster ${facts.cluster.context}.\n`);
  if (!(await prompt.confirm("Create them?"))) return;
  if (!run("make", ["k8s-bootstrap"])) throw new Error("The cluster refused it. Look at the lines above.");
};

const entranceOf = async () => {
  const { ok, text } = await probe("kubectl", ["get", "services", "--all-namespaces", "-o", "json"]);
  if (!ok) return "";
  const [entrance] = JSON.parse(text).items.flatMap((service) => service.status?.loadBalancer?.ingress ?? []);
  return entrance?.ip ?? entrance?.hostname ?? "";
};

const pointNames = async ({ facts, prompt, run }) => {
  const unknown = facts.hosts.filter(({ isKnown }) => !isKnown).map(({ host }) => host);
  if (unknown.length === 0) return prompt.tell("Every address leads somewhere.");
  const entrance = await entranceOf();
  if (!entrance) return prompt.tell("The cluster has no public entrance yet. Install an ingress controller such as ingress-nginx, then come back: this step shows the address to point at.");
  const kind = /^[\d.]+$/.test(entrance) ? "A" : entrance.includes(":") ? "AAAA" : "CNAME";
  prompt.tell(`These records are missing at the company that manages your domain:\n\n${unknown.map((host) => `    ${kind.padEnd(6)}${host}  →  ${entrance}`).join("\n")}\n`);
  const domains = (await probe("doctl", ["compute", "domain", "list", "--format", "Domain", "--no-header"])).text.split("\n").filter(Boolean);
  const managed = unknown.map((host) => ({ host, domain: domains.find((domain) => host.endsWith(`.${domain}`)) })).filter(({ domain }) => domain);
  if (managed.length === 0) return prompt.tell("Add them there and come back. It can take some minutes until everyone sees them.");
  if (!(await prompt.confirm("Your DigitalOcean account manages this domain. Create them there?"))) return undefined;
  for (const { host, domain } of managed) {
    run("doctl", ["compute", "domain", "records", "create", domain, "--record-type", kind, "--record-name", host.slice(0, -domain.length - 1), "--record-data", kind === "CNAME" ? `${entrance}.` : entrance]);
  }
  return prompt.tell("Created. It can take some minutes until everyone sees them.");
};

export const steps = (facts) => {
  const targets = Object.values(facts.config.targets).filter(({ provider }) => provider === "kubernetes");
  if (targets.length === 0) return [];
  const { cluster, confirmed, hosts } = facts;
  const spaces = [...new Set(targets.map((target) => target.namespace ?? "default"))];
  const absent = spaces.filter((space) => !cluster.spaces.has(space));
  const unknown = hosts.filter(({ isKnown }) => !isKnown).map(({ host }) => host);
  return [
    {
      id: "cluster",
      group: GROUP,
      title: "Connect to the cluster",
      needs: ["tool-kubectl"],
      status: () => {
        if (!confirmed.context || confirmed.context !== cluster.context) return missing(cluster.context ? `kubectl works on ${cluster.context}: is it this one?` : "kubectl knows no cluster");
        return doneWhen(cluster.isReached, cluster.context, `${cluster.context} does not answer`);
      },
      run: connect,
    },
    {
      id: "bootstrap",
      group: GROUP,
      title: "Prepare the cluster",
      needs: ["cluster"],
      status: () => doneWhen(absent.length === 0, `namespace ${spaces.join(", ")}`, `no namespace ${absent.join(", ")}`),
      run: (session) => bootstrap(session, spaces),
    },
    ...(hosts.length > 0
      ? [{ id: "dns", group: GROUP, title: "Addresses", needs: ["cluster"], status: () => doneWhen(unknown.length === 0, listOf(hosts.map(({ host }) => host), 2), `${listOf(unknown, 2)} leads nowhere`), run: pointNames }]
      : []),
  ];
};

export const sendValues = async ({ facts, feed, memory }, unit) => {
  const { namespace = "default" } = facts.config.targets[unit.target];
  const manifest = await probe("kubectl", ["create", "secret", "generic", `${unit.name}-env`, "-n", namespace, `--from-env-file=${memory.file(`${unit.name}.env`)}`, "--dry-run=client", "-o", "yaml"]);
  if (!manifest.ok) throw new Error(manifest.problem);
  return feed("kubectl", ["apply", "-f", "-"], manifest.text);
};
