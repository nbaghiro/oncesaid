Pod::Spec.new do |s|
  s.name           = 'OncesaidTranscribe'
  s.version        = '0.1.0'
  s.summary        = 'Speech to text with word timings on the phone, using SpeechAnalyzer.'
  s.description    = 'Speech to text with word timings on the phone, using SpeechAnalyzer.'
  s.license        = 'UNLICENSED'
  s.author         = 'GalleoApp, Inc.'
  s.homepage       = 'https://oncesaid.app'
  s.platforms      = { :ios => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'OncesaidRecord'
  s.source_files = "**/*.swift"
  s.exclude_files = "**/*Check.swift"
  s.frameworks = 'AVFoundation', 'Speech'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
