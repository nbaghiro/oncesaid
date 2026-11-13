Pod::Spec.new do |s|
  s.name           = 'OncesaidClip'
  s.version        = '0.1.0'
  s.summary        = 'Exports a moment as a captioned share video or a trimmed audio file.'
  s.description    = 'Exports a moment as a captioned share video or a trimmed audio file.'
  s.license        = 'UNLICENSED'
  s.author         = 'GalleoApp, Inc.'
  s.homepage       = 'https://oncesaid.app'
  s.platforms      = { :ios => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.swift"
  s.frameworks = 'AVFoundation', 'CoreMedia', 'CoreVideo', 'CoreGraphics', 'CoreText', 'ImageIO', 'UniformTypeIdentifiers'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
