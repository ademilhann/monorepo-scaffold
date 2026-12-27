const API_PROBE_DELAY = 10;

const labels = (unit) => `app.kubernetes.io/name: ${unit.name}`;

const strategy = (unit) =>
  unit.single_replica ? "    type: Recreate" : "    rollingUpdate:\n      maxUnavailable: 0";

const deployment = (unit) => `# Created once by make factory-sync and yours from then on. The release replaces the image and the version.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${unit.name}
  labels:
    ${labels(unit)}
    app.kubernetes.io/version: "dev"
spec:
  replicas: 1
  selector:
    matchLabels:
      ${labels(unit)}
  strategy:
${strategy(unit)}
  template:
    metadata:
      labels:
        ${labels(unit)}
        app.kubernetes.io/version: "dev"
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: app
          image: ${unit.image}:dev
          ports:
            - name: http
              containerPort: ${unit.port}
          # kubectl create secret generic ${unit.name}-env --from-env-file=...
          envFrom:
            - secretRef:
                name: ${unit.name}-env
                optional: true
          readinessProbe:
            httpGet:
              path: ${unit.health.path}
              port: http
          livenessProbe:
            httpGet:
              path: ${unit.health.path}
              port: http
            initialDelaySeconds: ${API_PROBE_DELAY}
          resources:
            requests:
              cpu: 50m
              memory: 64Mi
            limits:
              memory: 512Mi
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: [ALL]
`;

const service = (unit) => `apiVersion: v1
kind: Service
metadata:
  name: ${unit.name}
  labels:
    ${labels(unit)}
spec:
  selector:
    ${labels(unit)}
  ports:
    - name: http
      port: 80
      targetPort: http
`;

const ingress = (unit, target) => {
  const host = new URL(unit.url).host;
  const issuer = target.cluster_issuer
    ? `  annotations:\n    cert-manager.io/cluster-issuer: ${target.cluster_issuer}\n`
    : "";
  const tls = target.cluster_issuer ? `  tls:\n    - hosts: [${host}]\n      secretName: ${unit.name}-tls\n` : "";
  return `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ${unit.name}
  labels:
    ${labels(unit)}
${issuer}spec:
  ingressClassName: ${target.ingress_class ?? "nginx"}
${tls}  rules:
    - host: ${host}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: ${unit.name}
                port:
                  name: http
`;
};

export const manifestFiles = (config) =>
  Object.fromEntries(
    config.units
      .filter((unit) => unit.provider === "kubernetes")
      .flatMap((unit) => [
        [`${unit.manifests}/deployment.yml`, deployment(unit)],
        [`${unit.manifests}/service.yml`, service(unit)],
        ...(unit.url ? [[`${unit.manifests}/ingress.yml`, ingress(unit, config.targets[unit.target])]] : []),
      ]),
  );
