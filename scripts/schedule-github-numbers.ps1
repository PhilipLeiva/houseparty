<#
.SYNOPSIS
  Run github-numbers.mjs every week through Windows Task Scheduler.
.DESCRIPTION
  Registers (or replaces) a task for the current user. It runs while you are signed in, which the sign-in of `gh` needs,
  and catches up if the PC was off at that time. Run it again after moving the repository. It changes docs/MARKET.md:
  commit that when you like. What happened is in github-numbers.log in the repository folder.
.PARAMETER Remove
  Delete the task instead.
#>
[CmdletBinding()]
param(
    [DayOfWeek]$Day = 'Tuesday',
    [string]$At = '12:00',
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$task = 'HouseParty GitHub numbers'
# The task's name before the app was renamed. Removed so it does not run twice.
Get-ScheduledTask -TaskName 'Housecast GitHub numbers' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false

if ($Remove) {
    Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
    return
}

$root = Split-Path $PSScriptRoot -Parent
$node = (Get-Command node).Source
$run = "& '$node' '$(Join-Path $PSScriptRoot 'github-numbers.mjs')' *>> '$(Join-Path $root 'github-numbers.log')'"
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -Command `"$run`""
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $Day -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Scheduled '$task' every $Day at $At."
