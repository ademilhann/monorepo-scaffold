#!/usr/bin/env bash

custom_user() {
  echo "${REGISTRY_USERNAME:-}"
}

custom_password() {
  echo "${REGISTRY_PASSWORD:-}"
}
