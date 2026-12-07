-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE sp_showMemberInfo 
@meberId nvarchar(200),
@month nvarchar(50),
@year nvarchar(50)
AS
BEGIN
	-- SET NOCOUNT ON added to prevent extra result sets from
	-- interfering with SELECT statements.
	SET NOCOUNT ON;

    -- Insert statements for procedure here
	select d.*,f.FacilityDescription,f.FacilityCode 
from [tblBillingMains] as [m] 
inner join [tblBillingDetails] as [d] on [m].[id] = [d].[billingId] 
inner join [tblFacilitySegmentMasters] as [f] on [f].[FacilityCode] = [d].[facilityId] 
where [m].[memberId] = @meberId and [m].[billingMonth] = @month
 and [m].[billingYear] = @year 
END
