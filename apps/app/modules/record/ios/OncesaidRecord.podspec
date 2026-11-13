Pod::Spec.new do |s|
  s.name           = 'OncesaidRecord'
  s.version        = '0.1.0'
  s.summary        = 'Records journal entries in crash-safe segments with loudness peaks and live audio.'
  s.description    = 'Records journal entries in crash-safe segments with loudness peaks and live audio.'
  s.license        = 'UNLICENSED'
  s.author         = 'GalleoApp, Inc.'
  s.homepage       = 'https://oncesaid.app'
  s.platforms      = { :ios => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.swift"
  s.frameworks = 'AVFoundation', 'CallKit'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
