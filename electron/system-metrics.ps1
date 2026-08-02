$ErrorActionPreference = 'Stop'
$unsupported = [System.Collections.Generic.List[string]]::new()
$errors = [System.Collections.Generic.List[string]]::new()

$cpu = $null
try {
  $processor = Get-CimInstance Win32_Processor | Select-Object -First 1
  $counter = Get-Counter '\Processor(_Total)\% Processor Time' -MaxSamples 1
  $cpuUsage = [math]::Round($counter.CounterSamples[0].CookedValue, 1)
  $cpuTemp = $null
  try {
    $thermal = Get-CimInstance MSAcpi_ThermalZoneTemperature -Namespace 'root\wmi' | Select-Object -First 1
    if ($null -ne $thermal.CurrentTemperature) {
      $cpuTemp = [math]::Round(([double]$thermal.CurrentTemperature / 10) - 273.15, 1)
    }
  } catch {
    $unsupported.Add('cpu.temperature')
  }
  $cpu = [ordered]@{
    name = (($processor.Name -replace ' +', ' ').Trim())
    usage_pct = $cpuUsage
    temp_c = $cpuTemp
  }
} catch {
  $unsupported.Add('cpu')
  $errors.Add("CPU: $($_.Exception.Message)")
}

$gpu = $null
$gpuSource = $null
try {
  $nvidia = Get-Command nvidia-smi -ErrorAction SilentlyContinue
  if ($nvidia) {
    $line = & $nvidia.Source '--query-gpu=name,memory.total,utilization.gpu,temperature.gpu' '--format=csv,noheader,nounits' 2>$null | Select-Object -First 1
    if ($LASTEXITCODE -eq 0 -and $line) {
      $parts = @($line -split ',' | ForEach-Object { $_.Trim() })
      if ($parts.Count -ge 4) {
        $gpu = [ordered]@{
          name = $parts[0]
          memory_total_bytes = [int64]([double]$parts[1] * 1MB)
          usage_pct = [math]::Round([double]$parts[2], 1)
          temp_c = [math]::Round([double]$parts[3], 1)
          provider = 'nvidia-smi'
        }
        $gpuSource = 'nvidia-smi'
      }
    }
  }
} catch {
  $errors.Add("nvidia-smi: $($_.Exception.Message)")
}

if ($null -eq $gpu) {
  try {
    $controller = Get-CimInstance Win32_VideoController | Select-Object -First 1
    $counter = Get-Counter '\GPU Engine(*)\Utilization Percentage' -MaxSamples 1
    $values = @($counter.CounterSamples | Where-Object { $_.CookedValue -ge 0 } | Select-Object -ExpandProperty CookedValue)
    $usage = if ($values.Count -gt 0) { [math]::Round(($values | Measure-Object -Maximum).Maximum, 1) } else { $null }
    $gpu = [ordered]@{
      name = (($controller.Name -replace ' +', ' ').Trim())
      memory_total_bytes = if ($controller.AdapterRAM) { [int64]$controller.AdapterRAM } else { $null }
      usage_pct = $usage
      temp_c = $null
      provider = 'Windows performance counters'
    }
    $gpuSource = 'Windows performance counters'
    $unsupported.Add('gpu.temperature')
  } catch {
    $unsupported.Add('gpu')
    $errors.Add("GPU: $($_.Exception.Message)")
  }
}

$memory = $null
try {
  $os = Get-CimInstance Win32_OperatingSystem
  $total = [int64]([double]$os.TotalVisibleMemorySize * 1KB)
  $used = [int64](([double]$os.TotalVisibleMemorySize - [double]$os.FreePhysicalMemory) * 1KB)
  $memory = [ordered]@{
    total_bytes = $total
    used_bytes = $used
    usage_pct = if ($total -gt 0) { [math]::Round(($used / $total) * 100, 1) } else { $null }
  }
} catch {
  $unsupported.Add('memory')
  $errors.Add("Memory: $($_.Exception.Message)")
}

$disks = @()
try {
  $disks = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
    $total = if ($null -ne $_.Size) { [int64]$_.Size } else { $null }
    $free = if ($null -ne $_.FreeSpace) { [int64]$_.FreeSpace } else { $null }
    [ordered]@{
      device = $_.DeviceID
      name = $_.VolumeName
      total_bytes = $total
      used_bytes = if ($null -ne $total -and $null -ne $free) { $total - $free } else { $null }
      free_bytes = $free
    }
  })
} catch {
  $unsupported.Add('disks')
  $errors.Add("Disks: $($_.Exception.Message)")
}

$network = $null
try {
  $statistics = @(Get-NetAdapterStatistics)
  $network = [ordered]@{
    received_bytes = [int64](($statistics | Measure-Object ReceivedBytes -Sum).Sum)
    sent_bytes = [int64](($statistics | Measure-Object SentBytes -Sum).Sum)
  }
} catch {
  $unsupported.Add('network')
  $errors.Add("Network: $($_.Exception.Message)")
}

$processes = @()
try {
  $processes = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process |
    Where-Object { $_.IDProcess -gt 0 -and $_.Name -notin @('_Total', 'Idle') } |
    Sort-Object -Property WorkingSet -Descending |
    Select-Object -First 15 |
    ForEach-Object {
      [ordered]@{
        pid = [int]$_.IDProcess
        name = $_.Name
        cpu_pct = if ($null -ne $_.PercentProcessorTime) { [double]$_.PercentProcessorTime } else { $null }
        memory_bytes = if ($null -ne $_.WorkingSet) { [int64]$_.WorkingSet } else { $null }
      }
    })
} catch {
  $unsupported.Add('processes')
  $errors.Add("Processes: $($_.Exception.Message)")
}

$services = @()
try {
  $services = @(Get-CimInstance Win32_Service |
    Sort-Object -Property Name |
    Select-Object -First 100 |
    ForEach-Object {
      [ordered]@{
        name = $_.Name
        display_name = $_.DisplayName
        status = $_.State
        start_type = $_.StartMode
      }
    })
} catch {
  $unsupported.Add('services')
  $errors.Add("Services: $($_.Exception.Message)")
}

$sources = @('PowerShell', 'CIM/WMI', 'Windows performance counters')
if ($gpuSource -eq 'nvidia-smi') { $sources += 'nvidia-smi' }
$result = [ordered]@{
  captured_at = [DateTimeOffset]::UtcNow.ToString('o')
  source = ($sources | Select-Object -Unique) -join ' + '
  unsupported = @($unsupported | Select-Object -Unique)
  stale = $false
  error = if ($errors.Count -gt 0) { $errors -join '; ' } else { $null }
  cpu = $cpu
  gpu = $gpu
  memory = $memory
  disks = $disks
  network = $network
  processes = $processes
  services = $services
}
$result | ConvertTo-Json -Compress -Depth 6
