FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS base
WORKDIR /app
EXPOSE 8080

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
ARG BUILD_CONFIGURATION=Release
WORKDIR /src
COPY ["umbraco-infoportal/umbraco-infoportal.csproj", "umbraco-infoportal/"]
RUN dotnet restore "umbraco-infoportal/umbraco-infoportal.csproj"
COPY . .
WORKDIR "/src/umbraco-infoportal"
RUN dotnet build "umbraco-infoportal.csproj" -c  $BUILD_CONFIGURATION -o /app/build

FROM build AS publish
ARG BUILD_CONFIGURATION=Release
RUN dotnet publish "umbraco-infoportal.csproj" -c  $BUILD_CONFIGURATION -o /app/publish /p:UseAppHost=false

# Tools for the nightly backup (scripts/backup), which a CronJob runs from this image.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS backup-tools
ARG SQLPACKAGE_VERSION=170.5.96
ARG RCLONE_VERSION=1.75.2
# From https://github.com/rclone/rclone/releases/download/v1.75.2/SHA256SUMS
ARG RCLONE_SHA256=349ac8fba6ff65d6247043f1750cdcb518ec5d500ef91463a10d37c0ccdf3702
# The tool also ships a net8.0 build and two copies of its package, about 200 MB that it does not run.
RUN dotnet tool install microsoft.sqlpackage --version "${SQLPACKAGE_VERSION}" --tool-path /opt/sqlpackage \
	&& rm -rf /opt/sqlpackage/.store/microsoft.sqlpackage/*/microsoft.sqlpackage/*/tools/net8.0 \
		/opt/sqlpackage/.store/microsoft.sqlpackage/*/microsoft.sqlpackage/*/*.nupkg
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /download
RUN curl -fsSLo rclone.zip "https://github.com/rclone/rclone/releases/download/v${RCLONE_VERSION}/rclone-v${RCLONE_VERSION}-linux-amd64.zip" \
	&& echo "${RCLONE_SHA256}  rclone.zip" | sha256sum -c - \
	&& unzip -j rclone.zip "*/rclone" -d /opt/bin

FROM base AS final
WORKDIR /app
COPY --from=publish /app/publish .

RUN apt-get update \
	&& apt-get install -y --no-install-recommends tar ca-certificates curl jq \
	&& apt-get clean && rm -rf /var/lib/apt/lists/*

COPY --from=backup-tools /opt/sqlpackage /opt/sqlpackage
COPY --from=backup-tools /opt/bin/ /usr/local/bin/
COPY --chmod=755 scripts/backup/backup.sh /usr/local/bin/backup.sh
ENV PATH="${PATH}:/opt/sqlpackage"

ENTRYPOINT ["dotnet", "umbraco-infoportal.dll"]
