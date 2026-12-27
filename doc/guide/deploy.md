[Documentation](../README.md) / Guides

# Deploy

`targets` in `factory.yml` names the places, and each unit points at one with `target`. You can use several at once, even two of the same
kind. The release builds one image per unit, scans it, and hands it to the target.

```mermaid
flowchart LR
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Unit["Unit<br/>shop-api"]:::agent --> Image["Image<br/>built and scanned"]:::machine --> Registry["Registry"]:::machine
  Registry --> K["Kubernetes"]:::good
  Registry --> R["Railway"]:::good
  Registry --> O["Coolify"]:::good
```

The way up to the registry is always the same. Only the last step knows the provider, so moving a unit is one line:

```yaml
targets:
  production: { provider: kubernetes, auth: digitalocean, cluster: my-cluster, namespace: shop, domain: example.com }
  edge: { provider: railway, environment_id: … }
  home: { provider: coolify, url: https://coolify.example.com }
```

`url` of a unit is where the release looks after the deploy. Without it there is no watch, and so no automatic rollback of that unit.

The database, the cache and other services are not part of the factory. Create them at the provider, and give the unit their address.

`make init-doctor` does the steps below with you, under *Where it runs*: it creates the namespace and the services, writes their ids
into `factory.yml`, shows the DNS records and sends the settings. This page says what happens and how to do it by hand.

## Kubernetes

1. `auth: digitalocean` uses `DIGITALOCEAN_ACCESS_TOKEN` and the name of the `cluster`. `auth: kubeconfig` works with any cluster and
   takes the whole file as the secret `KUBECONFIG`; give that account rights in its namespace only.
2. The manifests are created once under `k8s/<product>/<unit>/` and are yours from then on: deployment, service, and an ingress
   when the unit has a `url`. With `cluster_issuer` the ingress asks cert-manager for a certificate.
3. `make k8s-bootstrap` creates the namespace and the pull secret in the cluster `kubectl` points at.
4. Runtime values: `kubectl create secret generic <unit>-env --from-env-file=<file> -n <namespace>`.

The containers run without root, without extra capabilities and with a memory limit of 512 MiB. Raise it in the manifest.

## Railway

1. Create a project and one empty service per unit. Give a private image its registry credentials in the service settings.
2. `environment_id` and `service_id` are in the address of the service page.
3. Create a **project token** for that environment: `RAILWAY_TOKEN`.
4. Set `PORT` to 8080 and the other runtime values in the service.

## Coolify

1. Create one application per unit of the kind *Docker Image*, on port 8080. The server needs access to the registry.
2. `service_id` is the uuid of the application, in its address.
3. Create an API token with the permissions read, write and deploy: `COOLIFY_TOKEN`.

The Railway and Coolify drivers are tested against stand-ins of their APIs. Release something small first.

## Images
`registry.provider` is `ghcr` (no secret needed in CI), `digitalocean`, or `custom` with `REGISTRY_USERNAME` and `REGISTRY_PASSWORD`. For the last
two set `image_prefix`, everything before the name of the image.

## Values a frontend is built with
`VITE_*` values are part of the bundle, and so public. Put them in the secret `BUILD_ENV_<UNIT>`, one `KEY=VALUE` per line, and give each an
`ARG` line in the `Dockerfile`. For example `BUILD_ENV_SHOP_UI_WEB` holds `VITE_API_URL=https://api.example.com`.

## Another provider
Add `scripts/deploy/providers/<name>.sh` with `<name>_apply`, `_snapshot`, `_restore` and `_undo`, and its name to `PROVIDERS` in
`factory/lib/config.mjs`.

---

[Previous: GitHub](github.md) · [All documents](../README.md) · [Next: Mobile](mobile.md)
