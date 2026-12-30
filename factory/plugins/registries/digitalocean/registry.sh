#!/usr/bin/env bash

digitalocean_user() {
  echo "${DIGITALOCEAN_ACCESS_TOKEN:-}"
}

digitalocean_password() {
  echo "${DIGITALOCEAN_ACCESS_TOKEN:-}"
}
