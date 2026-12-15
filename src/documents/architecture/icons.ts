import type { Component } from 'vue'
import {
  Box,
  Cloud,
  Cpu,
  Database,
  FileText,
  Globe,
  HardDrive,
  Layers,
  Lock,
  Monitor,
  Network,
  Router,
  Server,
  Shield,
  Smartphone,
  Zap,
} from 'lucide-vue-next'
import type { NodeBadge, NodeIcon } from './model'

export const NODE_ICON_COMPONENTS: Record<NodeIcon, Component> = {
  server: Server,
  vm: Cpu,
  pc: Monitor,
  router: Router,
  firewall: Shield,
  cloud: Cloud,
  mobile: Smartphone,
  container: Box,
  switch: Network,
}

export const NODE_BADGE_COMPONENTS: Record<Exclude<NodeBadge, 'none'>, Component> = {
  database: Database,
  file: FileText,
  internet: Globe,
  lock: Lock,
  cache: Zap,
  queue: Layers,
}

export const ZONE_BADGE_ICON = HardDrive
