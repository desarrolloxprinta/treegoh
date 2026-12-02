#!/usr/bin/env ruby
# frozen_string_literal: true

# ==============================================================================
# Treegoh iOS WidgetKit Target Injector (via CocoaPods Xcodeproj)
# ==============================================================================
# Inyecta el target nativo "TreegohWidgetExtension" (.appex) dentro de
# app/ios/Treegoh.xcodeproj tras ejecutar `npx expo prebuild --platform ios`
# para que iOS registre los widgets de Treegoh en la galería de Pantalla de Inicio
# y Pantalla de Bloqueo (estilo Duolingo y Spotify).
# ==============================================================================

require 'xcodeproj'
require 'fileutils'
require 'pathname'

app_dir = File.expand_path('..', __dir__)
ios_dir = File.join(app_dir, 'ios')
proj_path = File.join(ios_dir, 'Treegoh.xcodeproj')
widget_src_dir = File.join(app_dir, 'ios-widget')
widget_dest_dir = File.join(ios_dir, 'TreegohWidgetExtension')
native_src_dir = File.join(app_dir, 'ios-native')
main_app_dir = File.join(ios_dir, 'Treegoh')

unless File.exist?(proj_path)
  puts "[TreegohNative] No se encontró #{proj_path}, omitiendo inyección."
  exit 0
end

project = Xcodeproj::Project.open(proj_path)
main_target = project.targets.find { |t| t.name == 'Treegoh' } || project.targets.first

# ------------------------------------------------------------------------------
# 1. Inyección del grabador nativo de voz larga duración (TreegohVoiceRecorder.m)
# ------------------------------------------------------------------------------
voice_src_file = File.join(native_src_dir, 'TreegohVoiceRecorder.m')
if File.exist?(voice_src_file) && Dir.exist?(main_app_dir)
  voice_dest_file = File.join(main_app_dir, 'TreegohVoiceRecorder.m')
  FileUtils.cp(voice_src_file, voice_dest_file)

  main_group = project.main_group.find_subpath('Treegoh', true)
  group_real_dir = main_group.real_path
  rel_voice_path = Pathname.new(voice_dest_file).relative_path_from(group_real_dir).to_s

  existing_voice_ref = main_target.source_build_phase.files.find do |bf|
    bf.file_ref && bf.file_ref.path && bf.file_ref.path.end_with?('TreegohVoiceRecorder.m')
  end

  if existing_voice_ref && existing_voice_ref.file_ref
    existing_voice_ref.file_ref.path = rel_voice_path
    puts "[TreegohVoice] Ruta de TreegohVoiceRecorder.m verificada: #{rel_voice_path} (base: #{group_real_dir})."
  else
    voice_file_ref = main_group.new_file(rel_voice_path)
    main_target.source_build_phase.add_file_reference(voice_file_ref, true)
    puts "[TreegohVoice] Módulo nativo inyectado en target Treegoh: #{rel_voice_path} (base: #{group_real_dir})."
  end

  has_avfoundation = main_target.frameworks_build_phase.files.any? do |bf|
    bf.file_ref && bf.file_ref.name == 'AVFoundation.framework'
  end
  unless has_avfoundation
    av_ref = project.frameworks_group.new_reference('System/Library/Frameworks/AVFoundation.framework')
    av_ref.name = 'AVFoundation.framework'
    av_ref.source_tree = 'SDKROOT'
    main_target.frameworks_build_phase.add_file_reference(av_ref, true)
  end

  project.save
end

# ------------------------------------------------------------------------------
# 1B. Inyección del shader Metal nativo de fondo (TreegohMeshShaderView.m)
# ------------------------------------------------------------------------------
mesh_src_file = File.join(native_src_dir, 'TreegohMeshShaderView.m')
if File.exist?(mesh_src_file) && Dir.exist?(main_app_dir)
  mesh_dest_file = File.join(main_app_dir, 'TreegohMeshShaderView.m')
  FileUtils.cp(mesh_src_file, mesh_dest_file)

  main_group = project.main_group.find_subpath('Treegoh', true)
  group_real_dir = main_group.real_path
  rel_mesh_path = Pathname.new(mesh_dest_file).relative_path_from(group_real_dir).to_s

  existing_mesh_ref = main_target.source_build_phase.files.find do |bf|
    bf.file_ref && bf.file_ref.path && bf.file_ref.path.end_with?('TreegohMeshShaderView.m')
  end

  if existing_mesh_ref && existing_mesh_ref.file_ref
    existing_mesh_ref.file_ref.path = rel_mesh_path
    puts "[TreegohMesh] Ruta de TreegohMeshShaderView.m verificada: #{rel_mesh_path}."
  else
    mesh_file_ref = main_group.new_file(rel_mesh_path)
    main_target.source_build_phase.add_file_reference(mesh_file_ref, true)
    puts "[TreegohMesh] Shader Metal nativo inyectado en target Treegoh: #{rel_mesh_path}."
  end

  ['Metal.framework', 'MetalKit.framework'].each do |fw_name|
    has_fw = main_target.frameworks_build_phase.files.any? do |bf|
      bf.file_ref && bf.file_ref.name == fw_name
    end
    unless has_fw
      fw_ref = project.frameworks_group.new_reference("System/Library/Frameworks/#{fw_name}")
      fw_ref.name = fw_name
      fw_ref.source_tree = 'SDKROOT'
      main_target.frameworks_build_phase.add_file_reference(fw_ref, true)
    end
  end

  project.save
end

# ------------------------------------------------------------------------------
# 1C. Inyección del puente nativo de Calendario y Recordatorios (TreegohCalendarBridge.m)
# ------------------------------------------------------------------------------
cal_src_file = File.join(native_src_dir, 'TreegohCalendarBridge.m')
if File.exist?(cal_src_file) && Dir.exist?(main_app_dir)
  cal_dest_file = File.join(main_app_dir, 'TreegohCalendarBridge.m')
  FileUtils.cp(cal_src_file, cal_dest_file)

  main_group = project.main_group.find_subpath('Treegoh', true)
  group_real_dir = main_group.real_path
  rel_cal_path = Pathname.new(cal_dest_file).relative_path_from(group_real_dir).to_s

  existing_cal_ref = main_target.source_build_phase.files.find do |bf|
    bf.file_ref && bf.file_ref.path && bf.file_ref.path.end_with?('TreegohCalendarBridge.m')
  end

  if existing_cal_ref && existing_cal_ref.file_ref
    existing_cal_ref.file_ref.path = rel_cal_path
    puts "[TreegohCalendar] Ruta de TreegohCalendarBridge.m verificada: #{rel_cal_path}."
  else
    cal_file_ref = main_group.new_file(rel_cal_path)
    main_target.source_build_phase.add_file_reference(cal_file_ref, true)
    puts "[TreegohCalendar] Puente EventKit/Notifications inyectado en target Treegoh: #{rel_cal_path}."
  end

  ['EventKit.framework', 'UserNotifications.framework'].each do |fw_name|
    has_fw = main_target.frameworks_build_phase.files.any? do |bf|
      bf.file_ref && bf.file_ref.name == fw_name
    end
    unless has_fw
      fw_ref = project.frameworks_group.new_reference("System/Library/Frameworks/#{fw_name}")
      fw_ref.name = fw_name
      fw_ref.source_tree = 'SDKROOT'
      main_target.frameworks_build_phase.add_file_reference(fw_ref, true)
    end
  end

  project.save
end

# ------------------------------------------------------------------------------
# 2. Inyección del target nativo TreegohWidgetExtension (iOS WidgetKit)
# ------------------------------------------------------------------------------
FileUtils.mkdir_p(widget_dest_dir)
FileUtils.cp(File.join(widget_src_dir, 'TreegohSanctuaryWidget.swift'), File.join(widget_dest_dir, 'TreegohSanctuaryWidget.swift'))
FileUtils.cp(File.join(widget_src_dir, 'Info.plist'), File.join(widget_dest_dir, 'Info.plist'))

existing_widget = project.targets.find { |t| t.name == 'TreegohWidgetExtension' }
if existing_widget
  puts "[TreegohWidget] El target TreegohWidgetExtension ya existe en Treegoh.xcodeproj."
  exit 0
end

puts "[TreegohWidget] Creando target nativo TreegohWidgetExtension en #{proj_path}..."

widget_target = project.new_target(:app_extension, 'TreegohWidgetExtension', :ios, '16.0')

# Crear grupo en el árbol del proyecto Xcode
widget_group = project.main_group.find_subpath('TreegohWidgetExtension', true)
widget_group.set_source_tree('<group>')
widget_group.set_path('TreegohWidgetExtension')

swift_file_ref = widget_group.new_file('TreegohSanctuaryWidget.swift')
widget_group.new_file('Info.plist')

widget_target.source_build_phase.add_file_reference(swift_file_ref, true)

# Enlazar WidgetKit y SwiftUI
['WidgetKit', 'SwiftUI'].each do |fw_name|
  fw_ref = project.frameworks_group.new_reference("System/Library/Frameworks/#{fw_name}.framework")
  fw_ref.name = "#{fw_name}.framework"
  fw_ref.source_tree = 'SDKROOT'
  widget_target.frameworks_build_phase.add_file_reference(fw_ref, true)
end

# Leer versión del target principal para que coincida exactamente (requisito de App Store Connect)
main_build_settings = main_target.build_configurations.first.build_settings
marketing_version = main_build_settings['MARKETING_VERSION'] || '1.1.0'
project_version = main_build_settings['CURRENT_PROJECT_VERSION'] || '3'

widget_target.build_configurations.each do |config|
  s = config.build_settings
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.treegoh.app.TreegohWidget'
  s['INFOPLIST_FILE'] = 'TreegohWidgetExtension/Info.plist'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['SWIFT_VERSION'] = '5.0'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['SKIP_INSTALL'] = 'YES'
  s['DEVELOPMENT_TEAM'] = '855K4HU668'
  s['MARKETING_VERSION'] = marketing_version
  s['CURRENT_PROJECT_VERSION'] = project_version
  s['LD_RUNPATH_SEARCH_PATHS'] = '$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'
  s['CLANG_ENABLE_MODULES'] = 'YES'
  s['SWIFT_OPTIMIZATION_LEVEL'] = config.name == 'Release' ? '-O' : '-Onone'
end

# Añadir dependencia y fase "Embed App Extensions" (dst_subfolder_spec = 13 -> PlugIns) en Treegoh
main_target.add_dependency(widget_target)

embed_phase = main_target.copy_files_build_phases.find { |p| p.dst_subfolder_spec == '13' }
unless embed_phase
  embed_phase = main_target.new_copy_files_build_phase('Embed Foundation Extensions')
  embed_phase.dst_subfolder_spec = '13'
end

build_file = embed_phase.add_file_reference(widget_target.product_reference, true)
build_file.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

project.save
puts "[TreegohWidget] Target TreegohWidgetExtension inyectado y embebido correctamente en Treegoh.app/PlugIns."
