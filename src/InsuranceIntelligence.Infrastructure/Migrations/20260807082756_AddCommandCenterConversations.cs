using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InsuranceIntelligence.Infrastructure.Migrations
{
    /// <inheritdoc />
    /// <remarks>
    /// This migration was generated against a reset model snapshot, so it originally
    /// re-created all 31 tables that earlier migrations already make. That made a fresh
    /// database impossible to migrate ("There is already an object named 'AgentStates'").
    /// Its only genuine change is the CommandCenterConversations table and its two
    /// indexes, so that is all it now does. Databases that already applied the original
    /// form keep it in __EFMigrationsHistory and never run it again.
    /// </remarks>
    public partial class AddCommandCenterConversations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CommandCenterConversations",
                columns: table => new
                {
                    ConversationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerUserId = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    LastActivityAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    TenantId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    WorkspaceId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    PayloadJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CommandCenterConversations", x => x.ConversationId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CommandCenterConversations_TenantId_WorkspaceId",
                table: "CommandCenterConversations",
                columns: new[] { "TenantId", "WorkspaceId" });

            migrationBuilder.CreateIndex(
                name: "IX_CommandCenterConversations_TenantId_WorkspaceId_OwnerUserId_Status_LastActivityAt",
                table: "CommandCenterConversations",
                columns: new[] { "TenantId", "WorkspaceId", "OwnerUserId", "Status", "LastActivityAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CommandCenterConversations");
        }
    }
}
